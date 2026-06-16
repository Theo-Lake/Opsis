using Opsis.Backend.Models;

namespace Opsis.Backend.Analysis;

public class RamAnalyzer
{
    public RamReading Analyze(float totalGb, float usedGb, float availableGb, float usagePercentage,
        float pageFileUsedGb, float pageFileTotalGb, float pageFileUsedPercentage, float pageFileAvailableGb,
        float cacheGb, float kernelGb, float appsGb)
    {
        return new RamReading()
        {
            TotalGb = totalGb,
            UsedGb = usedGb,
            AvailableGb = availableGb,
            UsagePercentage = usagePercentage,
            PageFileUsedGb = pageFileUsedGb,
            PageFileTotalGb = pageFileTotalGb,
            PageFileUsedPercentage = pageFileUsedPercentage,
            PageFileAvailableGb = pageFileAvailableGb,
            Pressure = usagePercentage >= 90 ? "Critical" : usagePercentage >= 75 ? "High" : usagePercentage >= 50 ? "Medium" : "Normal",
            IsPageFileActive = pageFileUsedPercentage > 10f,
            CacheGb = cacheGb,
            KernelGb = kernelGb,
            AppsGb = appsGb,
        };
    }
    
}

