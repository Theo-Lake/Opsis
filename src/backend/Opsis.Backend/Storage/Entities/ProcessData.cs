namespace Opsis.Backend.Storage.Entities;

public class ProcessData
{
    public int Id { get; set; }
    public DateTime Timestamp { get; set; }
    public int Pid { get; set; }
    public string Name { get; set; }
    public string Path { get; set; }
    public float CpuUsage { get; set; }
    public float RamUsage { get; set; }
    public float GpuUsage { get; set; }
    public string Priority { get; set; }
    public int ParentPid { get; set; }
    public string ParentName { get; set; }
    public bool IsSigned { get; set; }
    public float RiskScore { get; set; }
    public bool IsSuspicious { get; set; }

    // With-Argus vs "non-Argus" baseline label (see CpuData.ArgusEnabled).
    public bool ArgusEnabled { get; set; }
}
