namespace Opsis.Backend.Models;

public class RamReading
{
    public float TotalGb { get; set; }
    public float UsedGb { get; set; }
    public float AvailableGb { get; set; }
    public float UsagePercentage { get; set; }
    
    // Check if this is needed.
    public float PageFileUsedGb { get; set; }
    public float PageFileTotalGb { get; set; }
    public float PageFileUsedPercentage { get; set; }
    public float PageFileAvailableGb { get; set; }
    public string Pressure { get; set; }
    public bool IsPageFileActive { get; set; }

    // Allocation breakdown for the map — derived from perf counters.
    public float CacheGb { get; set; }   // file-system cache (standby)
    public float KernelGb { get; set; }  // kernel paged + non-paged pools
    public float AppsGb { get; set; }    // derived: used - cache - kernel
    
    public override string ToString()
    {
        //TODO check if this is correct
        return $"\n RAM Total = {TotalGb:F1} Gb" +
               $"\n RAM Used = {UsedGb:F1} Gb" +
               $"\n RAM Available = {AvailableGb:F1} Gb" +
               $"\n RAM Usage = {UsagePercentage:F1}% | Pressure: {Pressure}" +
               $"\n Page File Total = {PageFileTotalGb:F1} Gb | Used = {PageFileUsedGb:F1} Gb | Usage = {PageFileUsedPercentage:F1}% | Available = {PageFileAvailableGb:F1} Gb" +
               $"\n Page File Active: {IsPageFileActive}";
    }
}