namespace Opsis.Backend.Storage.Entities;

public class ProcessDailySummary
{
    public string Day { get; set; } = "";
    public string Name { get; set; } = "";
    public string Path { get; set; } = "";
    public bool ArgusEnabled { get; set; }
    public long SampleCount { get; set; }
    public double CpuSum { get; set; }
    public double CpuSumSquares { get; set; }
    public double CpuMin { get; set; }
    public double CpuMax { get; set; }
    public double RamSum { get; set; }
    public double RamSumSquares { get; set; }
    public double RamMin { get; set; }
    public double RamMax { get; set; }
    public double GpuSum { get; set; }
    public double GpuSumSquares { get; set; }
    public double GpuMin { get; set; }
    public double GpuMax { get; set; }
    public double RiskSum { get; set; }
    public double RiskSumSquares { get; set; }
    public double RiskMin { get; set; }
    public double RiskMax { get; set; }
    public long SuspiciousCount { get; set; }
}
