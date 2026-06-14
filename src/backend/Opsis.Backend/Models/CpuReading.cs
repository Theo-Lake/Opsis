namespace Opsis.Backend.Models;

// Data container for CPUreading
public class CpuReading
{
    public float Usage {get; set;}
    public string Status {get; set;}
    public float[] PerCoreUsage {get; set;}
    public float Temperature {get; set;}
    public float[] ClockSpeed {get; set;}
    public float Voltage {get; set;}
    public float PowerDraw {get; set;}
    public float FanSpeed {get; set;}
    public bool IsThrottling {get; set;}
    public string TemperatureStatus { get; set; }
    public float AverageClock { get; set; }
    public string ProcessorName { get; set; }
    public int PCoreCount { get; set; } // -1 = no P/E distinction (AMD, older Intel)
    
    public override string ToString()
    {
        string coreUsages = PerCoreUsage != null ? string.Join(", ", PerCoreUsage.Select(c => $"{c:F1}%")) : "N/A";
        string clockSpeeds = ClockSpeed != null ? string.Join(", ", ClockSpeed.Select(c => $"{c:F0}MHz")) : "N/A";

        return $"\n Usage: {Usage:F1}% | Status: {Status} | Temp: {Temperature:F1}°C | TempStatus: {TemperatureStatus} | " +
               $"\n Power: {PowerDraw:F1}W | Fan: {FanSpeed:F1}RPM | Voltage: {Voltage:F2}V | " +
               $"\n Throttling: {IsThrottling} | Avg Clock: {AverageClock:F0}MHz | Core Usages: [{coreUsages}] | Clock Speeds: [{clockSpeeds}]";
    }
    
}