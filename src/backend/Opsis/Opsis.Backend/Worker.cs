using System.Diagnostics;

namespace Opsis.Backend
{
    public class Worker : BackgroundService
    {
        private readonly ILogger<Worker> _logger;
        private readonly PerformanceCounter _cpuCounter;

        public Worker(ILogger<Worker> logger)
        {
            _logger = logger;
            _cpuCounter = new PerformanceCounter("Processor", "% Processor Time", "_Total");
        }

        // overrides original method to execute logging with delay. (pinging)
        // reason to use token is for this attribute, that allows program to run until cancellation occurs.

        public override void Dispose()
        {
            // Disposing windows resource after it is used.
            _cpuCounter.Dispose();
            base.Dispose(); 
        }
        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {

            _cpuCounter.NextValue(); //first value is always 0 for safety purposes. (thus skip)
            
            
            // This runs until the server is killed, thus the logic of constant observation should go inside this loop.
            while (!stoppingToken.IsCancellationRequested)
            {
                float val = _cpuCounter.NextValue();
                _logger.LogInformation("CPU: {cpu:F1}%", val);
                await Task.Delay(1000, stoppingToken);
                
            }
        }
    }
}
