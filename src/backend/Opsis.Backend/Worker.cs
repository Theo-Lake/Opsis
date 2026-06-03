using Opsis.Backend.Analysis;
using Opsis.Backend.Collectors;
using Opsis.Backend.Models;

namespace Opsis.Backend;

// Main background service — orchestrates all collectors and analyzers on a fixed interval.
public class Worker : BackgroundService
{
    // Reserving variable on the class
    private readonly ILogger<Worker> _logger;
    private readonly ICpuCollector _cpuCollector;
    private readonly CpuAnalyzer _cpuAnalyzer;
   
    // When worker is created, all classes inside are instantiated.
    public Worker(ILogger<Worker> logger, ICpuCollector cpuCollector, CpuAnalyzer cpuAnalyzer)
    {
        _logger = logger;
        _cpuCollector = cpuCollector;
        _cpuAnalyzer = cpuAnalyzer;
    }

    // Entry point for the background service. Runs until the host receives a shutdown signal.
    // stoppingToken is cancelled automatically on application shutdown.
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            // Collector and analyzer calls will go here.

            float usage = _cpuCollector.GetUsage();
            CpuReading reading = _cpuAnalyzer.Analyze(usage);
            _logger.LogInformation("CPU: {usage:F1}% — {status}", reading.Usage, reading.Status);
            
            await Task.Delay(1000, stoppingToken);
        }
    }
}
