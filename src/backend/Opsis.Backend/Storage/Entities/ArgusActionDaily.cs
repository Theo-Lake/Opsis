namespace Opsis.Backend.Storage.Entities;

// Compact impact history: one row per UTC day, process and action type.
public sealed class ArgusActionDaily
{
    public string Day { get; set; } = "";
    public string ProcessName { get; set; } = "";
    public string ActionType { get; set; } = "";
    public long Count { get; set; }
    public double RamFreedMb { get; set; }
    public double CpuSecondsSaved { get; set; }
    public long PredictedCount { get; set; }
}
