using Opsis.Backend.Analysis;
using Opsis.Backend.Models;

namespace Opsis.Backend.Services;

// Reads the latest process data from the cache — never blocks the Worker loop.
public class ProcessService
{
    private readonly ILogger<ProcessService> _logger;
    private readonly ProcessCache _cache;
    private readonly ProcessAnalyzer _processAnalyzer;

    public ProcessService(ILogger<ProcessService> logger, ProcessCache cache, ProcessAnalyzer processAnalyzer)
    {
        _logger = logger;
        _cache = cache;
        _processAnalyzer = processAnalyzer;
    }

    public List<ProcessReading> Collect()
    {
        var processes = _cache.Get();
        var analyzed = _processAnalyzer.AnalyzeAll(processes);
        _logger.LogDebug("Process cache read — {count} processes", analyzed.Count);
        return analyzed;
    }
}
