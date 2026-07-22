using System.Diagnostics;
using Microsoft.AspNetCore.SignalR;
using Opsis.Backend.Collectors;
using Opsis.Backend.Management.Policy;
using Opsis.Backend.Models;
using Opsis.Backend.Services;
using Opsis.Backend.Storage;
using Opsis.Backend.TransportServices;

namespace Opsis.Backend;

// Main background service — orchestrates all collectors and analyzers on a fixed interval.
public class Worker : BackgroundService
{
    private readonly ILogger<Worker> _logger;
    private readonly CpuService _cpuService;
    private readonly ProcessService _processService;
    private readonly RamService _ramService;
    private readonly GpuService _gpuService;
    private readonly IStorageService _storageService;
    private readonly IHubContext<TelemetryHub> _telemetryHub;
    private readonly MonitoringState _monitoringState;
    private readonly SystemActivityService _systemActivity;
    private volatile bool _argusBusy;   // a scoring run is in flight - skip this tick's Argus pass
    private bool _broadcastsSkipped;
    private readonly MlEndpoint _mlEndpoint;
    private readonly IPolicyEngine _policyEngine;

    public Worker(ILogger<Worker> logger, CpuService cpuService, ProcessService processService, RamService ramService, GpuService gpuService, IStorageService storageService, IHubContext<TelemetryHub> telemetryHub, MonitoringState monitoringState, SystemActivityService systemActivity, MlEndpoint mlEndpoint, IPolicyEngine policyEngine)
    {
        _logger = logger;
        _cpuService = cpuService;
        _processService = processService;
        _ramService = ramService;
        _gpuService = gpuService;
        _storageService = storageService;
        _telemetryHub = telemetryHub;
        _monitoringState = monitoringState;
        _systemActivity = systemActivity;
        _mlEndpoint = mlEndpoint;
        _policyEngine = policyEngine;
    }

    // Entry point for the background service. Runs until the host receives a shutdown signal.
    // stoppingToken is cancelled automatically on application shutdown.
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            // Stand down while the user paused, OR while a heavy exclusive op runs (DB delete/optimize
            // or a model retrain) - collecting + writing would fight the operation for the DB/scorer.
            if (!_monitoringState.IsRunning || _systemActivity.IsBusy)
            {
                try { await Task.Delay(500, stoppingToken); } catch (OperationCanceledException) { break; }
                continue;
            }

            var tickTimer = Stopwatch.StartNew();
            var stage = Stopwatch.StartNew();

            // LHM sensors are refreshed by LhmRefreshService on its own loop (an Update() costs
            // ~500ms in driver calls) - collectors below just read the latest computed values.

            CpuReading? cpuReading = null;
            List<ProcessReading>? processReading = null;
            RamReading? ramReading = null;
            GpuReading? gpuReading = null;
            long msCpu, msProc, msRam, msGpu, msCast;

            try
            {
                stage.Restart();
                cpuReading = _cpuService.Collect();
                msCpu = stage.ElapsedMilliseconds;
            }
            catch (Exception e)
            {
                _logger.LogError(e, "Error during CPU Telemetry collection.");
                continue;
            }

            try
            {
                stage.Restart();
                processReading = _processService.Collect();
                msProc = stage.ElapsedMilliseconds;
            }
            catch (Exception e)
            {
                _logger.LogError(e, "Error during Process Telemetry collection.");
                continue;
            }

            try
            {
                stage.Restart();
                ramReading = _ramService.Collect();
                msRam = stage.ElapsedMilliseconds;
            }
            catch (Exception e)
            {
                _logger.LogError(e, "Error during RAM Telemetry collection.");
                continue;
            }

            try
            {
                stage.Restart();
                gpuReading = _gpuService.Collect();
                msGpu = stage.ElapsedMilliseconds;
            }
            catch (Exception e)
            {
                _logger.LogError(e, "Error during GPU Telemetry collection.");
                continue;
            }

            // Persist the complete telemetry tick in one SQLite transaction. Collection timings
            // above remain collector-only, while the total tick still includes persistence cost.
            await _storageService.SaveTickAsync(cpuReading, ramReading, gpuReading, processReading);

            try
            {
                stage.Restart();
                if (TelemetryHub.HasTelemetryViewers)
                {
                    if (_broadcastsSkipped)
                        _logger.LogDebug("Telemetry client connected; broadcasts resumed.");
                    _broadcastsSkipped = false;
                    await TelemetryHub.BroadcastAsync(
                        _telemetryHub, cpuReading, ramReading, gpuReading, processReading);
                }
                else if (!_broadcastsSkipped)
                {
                    _broadcastsSkipped = true;
                    _logger.LogDebug("No telemetry clients connected; broadcasts skipped.");
                }
            }
            catch (Exception e)
            {
                _logger.LogError(e, "Error broadcasting telemetry.");
            }
            msCast = stage.ElapsedMilliseconds;

            // Argus runs OFF the tick's critical path: the readings are snapshotted into the
            // request, then scoring + policy run in parallel while telemetry moves on - the ML
            // round trip (~300ms) must not slow the loop. _argusBusy skips a tick instead of
            // stacking overlapping scoring runs when the scorer is slow.
            if (_monitoringState.ArgusEnabled && !_argusBusy)
            {
                var argusGeneration = _monitoringState.ArgusGeneration;
                //TODO add disk later and Time to ML
                var request = new MlScoreRequest(
                    new MlSystem(cpuReading.Usage, ramReading.UsagePercentage,
                        ramReading.UsedGb * 1024,                        // scorer expects MB
                        DateTimeOffset.UtcNow.ToUnixTimeSeconds()),      // epoch seconds
                    processReading.Select(p => new MlProc(p.Pid, p.Name, p.CpuUsage, p.RamUsage)).ToList());

                _argusBusy = true;
                _ = Task.Run(async () =>
                {
                    try
                    {
                        var diagnosis = await _mlEndpoint.ScoreAsync(request);
                        // Turning Argus off invalidates every request already in flight. Comparing
                        // the generation also rejects work from an older off/on session.
                        if (!_monitoringState.ArgusEnabled ||
                            _monitoringState.ArgusGeneration != argusGeneration)
                            return;
                        _policyEngine.Evaluate(diagnosis);
                        if (diagnosis.Count > 0 && TelemetryHub.HasTelemetryViewers)
                            await TelemetryHub.BroadcastArgusScatterAsync(_telemetryHub, diagnosis);
                    }
                    catch (Exception e)
                    {
                        _logger.LogError(e, "Argus tick failed.");
                    }
                    finally
                    {
                        _argusBusy = false;
                    }
                });
            }

            tickTimer.Stop();
            // Stage breakdown so a slow tick names its collector culprit. The label
            // matches what this tick's rows were stamped with (with-Argus vs the non-Argus baseline).
            _logger.LogInformation(
                "Tick {ms}ms | cpu {cpu} | proc {proc} | ram {ram} | gpu {gpu} | cast {cast} | {argus}",
                tickTimer.ElapsedMilliseconds, msCpu, msProc, msRam, msGpu, msCast,
                _monitoringState.ArgusEnabled ? "Argus" : "NonArgus");

            try { await Task.Delay(1000, stoppingToken); }
            catch (OperationCanceledException) { break; }
        }
    }
}
