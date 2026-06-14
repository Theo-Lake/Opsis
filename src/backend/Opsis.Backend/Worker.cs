using System.Diagnostics;
using Microsoft.AspNetCore.SignalR;
using Opsis.Backend.Collectors;
using Opsis.Backend.Models;
using Opsis.Backend.Services;
using Opsis.Backend.Storage;
using Opsis.Backend.TransportServices;

namespace Opsis.Backend;

// Main background service — orchestrates all collectors and analyzers on a fixed interval.
public class Worker : BackgroundService
{
    private readonly ILogger<Worker> _logger;
    private readonly LhmComputer _lhm;
    private readonly CpuService _cpuService;
    private readonly ProcessService _processService;
    private readonly RamService _ramService;
    private readonly GpuService _gpuService;
    private readonly IStorageService _storageService;
    private readonly IHubContext<TelemetryHub> _telemetryHub;
    private readonly MonitoringState _monitoringState;

    public Worker(ILogger<Worker> logger, LhmComputer lhm, CpuService cpuService, ProcessService processService, RamService ramService, GpuService gpuService, IStorageService storageService, IHubContext<TelemetryHub> telemetryHub, MonitoringState monitoringState)
    {
        _logger = logger;
        _lhm = lhm;
        _cpuService = cpuService;
        _processService = processService;
        _ramService = ramService;
        _gpuService = gpuService;
        _storageService = storageService;
        _telemetryHub = telemetryHub;
        _monitoringState = monitoringState;
    }

    // Entry point for the background service. Runs until the host receives a shutdown signal.
    // stoppingToken is cancelled automatically on application shutdown.
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            if (!_monitoringState.IsRunning)
            {
                try { await Task.Delay(500, stoppingToken); } catch (OperationCanceledException) { break; }
                continue;
            }

            var tickTimer = Stopwatch.StartNew();

            // Update all LHM hardware sensors once — CPU and GPU collectors read from this shared state.
            _lhm.Refresh();

            CpuReading? cpuReading = null;
            List<ProcessReading>? processReading = null;
            RamReading? ramReading = null;
            GpuReading? gpuReading = null;
            
            try
            {
                cpuReading = _cpuService.Collect();
                //_logger.LogInformation("CPU reading: {reading}", cpuReading.ToString());
                _logger.LogInformation("CPU telemetry ok");
                await _storageService.SaveCpuReadingAsync(cpuReading);

                //TODO Call TelemetryHub method
                //TODO Get from frontend if safeMode is off or on
                //TODO Call CPU management Method (input safeMode)
            }
            catch (Exception e)
            {
                _logger.LogError(e, "Error during CPU Telemetry collection.");
                continue;
            }

            try
            {
                processReading = _processService.Collect();
                _logger.LogDebug("Processes collected: {count}", processReading.Count);
                // foreach (var reading in processReading)
                 //  _logger.LogInformation("Process: {process}", reading.ToString());
                _logger.LogInformation("Process telemetry ok");
                await _storageService.SaveProcessReadingsAsync(processReading);
            }
            catch (Exception e)
            {
                _logger.LogError(e, "Error during Process Telemetry collection.");
                continue;
            }

            try
            {
                ramReading = _ramService.Collect();
                 //_logger.LogInformation("RAM reading: {reading}", ramReading.ToString());
                _logger.LogInformation("RAM reading ok");
                await _storageService.SaveRamReadingAsync(ramReading);
            }
            catch (Exception e)
            {
                _logger.LogError(e, "Error during RAM Telemetry collection.");
                continue;
            }

            try
            {
                gpuReading = _gpuService.Collect();
                //_logger.LogInformation("GPU reading: {reading}", gpuReading.ToString());
                _logger.LogInformation("GPU reading ok");
                await _storageService.SaveGpuReadingAsync(gpuReading);
            }
            catch (Exception e)
            {
                _logger.LogError(e, "Error during GPU Telemetry collection.");
                continue;
            }
            
            try
            {
                await TelemetryHub.BroadcastAsync(_telemetryHub, cpuReading, ramReading, gpuReading, processReading);
            }
            catch (Exception e)
            {
                _logger.LogError(e, "Error broadcasting telemetry.");
            }

            tickTimer.Stop();
            _logger.LogDebug("Worker tick completed in {ms}ms", tickTimer.ElapsedMilliseconds);

            try { await Task.Delay(1000, stoppingToken); }
            catch (OperationCanceledException) { break; }
        }
    }
}
