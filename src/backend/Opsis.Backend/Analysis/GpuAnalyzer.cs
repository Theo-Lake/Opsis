using Opsis.Backend.Models;

namespace Opsis.Backend.Analysis;

public class GpuAnalyzer
{
    public GpuReading Analyze(float usage, float powerDraw, float temperature, float clockSpeed, float vRamUsage, float vRamTotal)
    {
        float vRamUsagePercent = vRamTotal > 0 ? vRamUsage / vRamTotal * 100 : -1f;
        return new GpuReading
        {
            Usage = usage,
            PowerDraw = powerDraw,
            Temperature = temperature,
            ClockSpeed = clockSpeed,
            VRamUsage = vRamUsage,
            VRamTotal = vRamTotal,
            Status = usage >= 95 ? "Critical" : usage >= 70 ? "High" : "Normal",
            TemperatureStatus = temperature >= 90 ? "Critical" : temperature >= 75 ? "High" : "Normal",
            VRamUsagePercent = vRamUsagePercent,
            IsVRamPressure = vRamUsagePercent >= 90f
        };
    }
}

//TODO add actual analysis.