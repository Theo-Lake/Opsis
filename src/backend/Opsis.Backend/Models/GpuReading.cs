namespace Opsis.Backend.Models;

public class GpuReading
{
    public float Usage { get; set; }
    public float Temperature { get; set; }
    public float ClockSpeed { get; set; }
    public float PowerDraw { get; set; }
    public float VRamUsage { get; set; }
    public float VRamTotal { get; set; }
    public string Status { get; set; }
    public string TemperatureStatus { get; set; }
    public float VRamUsagePercent { get; set; }
    public bool IsVRamPressure { get; set; }
    public string GpuName { get; set; }
    
    
    public override string ToString()
    {
        return $"\n Usage: {Usage:F1}% | Status: {Status} | Temp: {Temperature:F1}°C | TempStatus: {TemperatureStatus} | " +
               $"\n Clock: {ClockSpeed:F0}MHz | Power: {PowerDraw:F1}W | " +
               $"\n VRAM: {VRamUsage:F1}GB / {VRamTotal:F1}GB ({VRamUsagePercent:F1}%) | VRAMPressure: {IsVRamPressure}";
    }
}