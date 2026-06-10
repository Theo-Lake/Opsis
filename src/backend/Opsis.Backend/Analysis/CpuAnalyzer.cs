using Opsis.Backend.Models;

namespace Opsis.Backend.Analysis;

public class CpuAnalyzer
{
    public CpuReading Analyze(float usage, float[] perCoreUsage, float temperature, float powerDraw, float[] clockSpeed, float voltage, float fanSpeed, float baseClock)
    {
        return new CpuReading
        {
            Usage = usage,
            Status = usage >= 80 ? "Critical" : usage >= 50 ? "High" : "Normal",
            PerCoreUsage = perCoreUsage,
            Temperature = temperature,
            ClockSpeed = clockSpeed,
            Voltage = voltage,
            PowerDraw = powerDraw,
            FanSpeed = fanSpeed,
            IsThrottling = temperature >= 90f && clockSpeed.Any(c => c < baseClock),
            TemperatureStatus = temperature >= 90 ? "Critical" : temperature >= 75 ? "High" : "Normal",
            AverageClock = clockSpeed.Length > 0 ? clockSpeed.Average() : -1f
        };
    }
}

//TODO fix this because this just builds a cpuReading not a cpuAnalysis, maybe both should be sent? idk