namespace Opsis.Backend.Collectors.RAM;

public interface IRamCollector
{
    float GetTotalRam();
    float GetUsedRam();
    float GetAvailableRam();
    float GetPageFileUsed();
    float GetPageFileTotal();
    
    float GetPageFileAvailable();
    float GetCacheGb();
    float GetKernelGb();
}