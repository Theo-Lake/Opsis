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
   
    // When worker is created, all classes inside are instantiated.
    public Worker(ILogger<Worker> logger, CpuService cpuService)
    {
        _logger = logger;
        _cpuService = cpuService;
    }

    // Entry point for the background service. Runs until the host receives a shutdown signal.
    // stoppingToken is cancelled automatically on application shutdown.
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            // Collector and analyzer calls will go here.

            //TODO call TelemetryHub method to send data to frontend.
            
            CpuReading? cpuReading = null;
            
            try
            {
                cpuReading = _cpuService.Collect();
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

            
            await Task.Delay(1000, stoppingToken);
        }
    }
}
