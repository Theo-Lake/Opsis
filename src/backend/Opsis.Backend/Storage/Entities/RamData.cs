namespace Opsis.Backend.Storage.Entities;

public class RamData
{
    public int Id { get; set; }
    public DateTime Timestamp { get; set; }
    public float TotalGb { get; set; }
    public float UsedGb { get; set; }
    public float AvailableGb { get; set; }
    public float UsagePercentage { get; set; }
    public string Pressure { get; set; }
    public float PageFileUsedGb { get; set; }
    public float PageFileTotalGb { get; set; }
    public float PageFileUsedPercentage { get; set; }
    public float PageFileAvailableGb { get; set; }
    public bool IsPageFileActive { get; set; }

    // With-Argus vs "non-Argus" baseline label (see CpuData.ArgusEnabled).
    public bool ArgusEnabled { get; set; }
}
