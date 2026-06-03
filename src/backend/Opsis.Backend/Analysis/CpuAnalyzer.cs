using Opsis.Backend.Models;

namespace Opsis.Backend.Analysis;

public class CpuAnalyzer
{
    public CpuReading Analyze(float usage)
    {
        return new CpuReading
        {
            Usage = usage,
            Status = usage >= 80 ? "Critical" : usage >= 50 ? "High" : "Normal"
        };
    }
}