using System.Diagnostics;
using Opsis.Backend.Analysis;
using Opsis.Backend.Collectors.CPU;
using Opsis.Backend.Models;
using Opsis.Backend.Services;

namespace Opsis.Backend;

// Main background service — orchestrates all collectors and analyzers on a fixed interval.
public class Worker : BackgroundService
{
    // Reserving variable on the class
    private readonly ILogger<Worker> _logger;
    private readonly CpuService _cpuService;
    private readonly ProcessService _processService;
   
    // When worker is created, all classes inside are instantiated.
    public Worker(ILogger<Worker> logger, CpuService cpuService, ProcessService processService)
    {
        _logger = logger;
        _cpuService = cpuService;
        _processService = processService;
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
            
            try
            {
                cpuReading = _cpuService.Collect();
                //_logger.LogInformation("CPU reading: {reading}", cpuReading.ToString());
                _logger.LogInformation("CPU telemetry ok"); 
                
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
                 //foreach (var reading in processReading)
                 //  _logger.LogInformation("Process: {process}", reading.ToString());
                _logger.LogInformation("Process telemetry ok");
            }
            catch (Exception e)
            {
                _logger.LogError(e, "Error during Process Telemetry collection.");
                continue;
            }

            
            tickTimer.Stop();
            _logger.LogDebug("Worker tick completed in {ms}ms", tickTimer.ElapsedMilliseconds);

            try { await Task.Delay(1000, stoppingToken); }
            catch (OperationCanceledException) { break; }
        }
    }
}
