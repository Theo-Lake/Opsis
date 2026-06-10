using System.Diagnostics;
using Opsis.Backend.Analysis;
using Opsis.Backend.Collectors.CPU;
using Opsis.Backend.Collectors.GPU;
using Opsis.Backend.Collectors.RAM;
using Opsis.Backend.Models;
using Opsis.Backend.Services;
using Opsis.Backend.Storage;

namespace Opsis.Backend;

// Main background service — orchestrates all collectors and analyzers on a fixed interval.
public class Worker : BackgroundService
{
    // Reserving variable on the class
    private readonly ILogger<Worker> _logger;
    private readonly CpuService _cpuService;
    private readonly ProcessService _processService;
    private readonly RamService _ramService;
    private readonly GpuService _gpuService;
    private readonly IStorageService _storageService;

    // When worker is created, all classes inside are instantiated.
    public Worker(ILogger<Worker> logger, CpuService cpuService, ProcessService processService, RamService ramService, GpuService gpuService, IStorageService storageService)
    {
        _logger = logger;
        _cpuService = cpuService;
        _processService = processService;
        _ramService = ramService;
        _gpuService =  gpuService;
        _storageService = storageService;
    }

    // Entry point for the background service. Runs until the host receives a shutdown signal.
    // stoppingToken is cancelled automatically on application shutdown.
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            var tickTimer = Stopwatch.StartNew();

            //TODO call TelemetryHub method to send data to frontend.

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
            
            tickTimer.Stop();
            _logger.LogDebug("Worker tick completed in {ms}ms", tickTimer.ElapsedMilliseconds);

            try { await Task.Delay(1000, stoppingToken); }
            catch (OperationCanceledException) { break; }
        }
    }
}
