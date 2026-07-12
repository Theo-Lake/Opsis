namespace Opsis.Backend.Storage.Entities;

public class CpuData
{
    public int Id { get; set; }
    public DateTime Timestamp { get; set; }
    public float Usage { get; set; }
    public string Status { get; set; }
    public float Temperature { get; set; }
    public string TemperatureStatus { get; set; }
    public float AverageClock { get; set; }
    public float Voltage { get; set; }
    public float PowerDraw { get; set; }
    public float FanSpeed { get; set; }
    public bool IsThrottling { get; set; }

    // Was Argus enabled when this row was collected? Splits telemetry into with-Argus vs the
    // "non-Argus" baseline for the Analytics with/without comparison.
    public bool ArgusEnabled { get; set; }
}