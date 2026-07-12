namespace Opsis.Backend.Storage.Entities;

public class GpuData
{
    public int Id { get; set; }
    public DateTime Timestamp { get; set; }
    public float Usage { get; set; }
    public string Status { get; set; }
    public float Temperature { get; set; }
    public string TemperatureStatus { get; set; }
    public float ClockSpeed { get; set; }
    public float PowerDraw { get; set; }
    public float VRamUsage { get; set; }
    public float VRamTotal { get; set; }
    public float VRamUsagePercent { get; set; }
    public bool IsVRamPressure { get; set; }

    // With-Argus vs "non-Argus" baseline label (see CpuData.ArgusEnabled).
    public bool ArgusEnabled { get; set; }
}
