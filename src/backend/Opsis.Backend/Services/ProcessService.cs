using Opsis.Backend.Models;

namespace Opsis.Backend.Services;

// Reads the latest process data from the cache — never blocks the Worker loop.
public class ProcessService
{
    private readonly ILogger<ProcessService> _logger;
    private readonly ProcessCache _cache;

    public ProcessService(ILogger<ProcessService> logger, ProcessCache cache)
    {
        _logger = logger;
        _cache = cache;
    }

    public List<ProcessReading> Collect()
    {
        var processes = _cache.Get();
        _logger.LogDebug("Process cache read — {count} processes", processes.Count);
        return processes;
    }
}
