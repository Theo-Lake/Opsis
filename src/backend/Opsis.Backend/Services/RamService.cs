using Opsis.Backend.Analysis;
using Opsis.Backend.Collectors.RAM;
using Opsis.Backend.Models;

namespace Opsis.Backend.Services;

public class RamService
{
    private readonly ILogger<RamService> _logger;
    private readonly IRamCollector _ramCollector;
    private readonly RamAnalyzer _ramAnalyzer;

    public RamService(ILogger<RamService> logger, IRamCollector ramCollector, RamAnalyzer ramAnalyzer)
    {
        _logger = logger;
        _ramCollector = ramCollector;
        _ramAnalyzer = ramAnalyzer;
    }

    public RamReading Collect()
    {
        float totalGb = _ramCollector.GetTotalRam();
        float usedGb  = _ramCollector.GetUsedRam();
        float availableGb = _ramCollector.GetAvailableRam();
        float usagePercentage = usedGb / totalGb * 100;
        float pageFileUsedGb = _ramCollector.GetPageFileUsed();
        float pageFileTotalGb = _ramCollector.GetPageFileTotal();
        float pageFileUsedPercentage  = pageFileUsedGb / pageFileTotalGb * 100;
        float pageFileAvailableGb = pageFileTotalGb - pageFileUsedGb;

        float cacheGb  = _ramCollector.GetCacheGb();
        float kernelGb = _ramCollector.GetKernelGb();
        float appsGb   = Math.Max(0f, usedGb - cacheGb - kernelGb);

        RamReading reading = _ramAnalyzer.Analyze(totalGb, usedGb, availableGb, usagePercentage, pageFileUsedGb, pageFileTotalGb, pageFileUsedPercentage, pageFileAvailableGb, cacheGb, kernelGb, appsGb);

        return reading;
    }
}