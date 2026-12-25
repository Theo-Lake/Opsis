using Opsis.Backend.Collectors.Processes;
using Opsis.Backend.Management;

namespace Opsis.Backend.Services;

// Runs independently of Worker — continuously collects process data and stores it in ProcessCache.
// Worker reads from the cache without waiting for collection to finish.
public class ProcessCollectionService : BackgroundService
{
    private readonly ILogger<ProcessCollectionService> _logger;
    private readonly IProcessCollector _processCollector;
    private readonly ProcessCache _cache;

    public ProcessCollectionService(ILogger<ProcessCollectionService> logger, IProcessCollector processCollector, ProcessCache cache)
    {
        _logger = logger;
        _processCollector = processCollector;
        _cache = cache;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                // Run on thread pool so it doesn't block the async host startup
                var processes = await Task.Run(() => _processCollector.GetAllProcesses(), stoppingToken);
                AppGrouping.Assign(processes);
                _cache.Update(processes);
                _logger.LogDebug("Process cache updated — {count} processes", processes.Count);
            }
            catch (OperationCanceledException)
            {
                break;
            }
            catch (Exception e)
            {
                _logger.LogError(e, "Error during process collection.");
            }

            // Wait 2 seconds between full collections — process list doesn't need sub-second refresh
            await Task.Delay(2000, stoppingToken);
        }
    }
}
