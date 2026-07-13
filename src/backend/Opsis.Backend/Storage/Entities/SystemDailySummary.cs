namespace Opsis.Backend.Storage.Entities;

public abstract class SystemDailySummary
{
    public string Day { get; set; } = "";
    public bool ArgusEnabled { get; set; }
    public long SampleCount { get; set; }
    public double UsageSum { get; set; }
    public double UsageSumSquares { get; set; }
    public double UsageMin { get; set; }
    public double UsageMax { get; set; }
}

public sealed class CpuDailySummary : SystemDailySummary
{
    public double TemperatureSum { get; set; }
    public double TemperatureSumSquares { get; set; }
    public double TemperatureMin { get; set; }
    public double TemperatureMax { get; set; }
    public long ThrottlingCount { get; set; }
}

public sealed class RamDailySummary : SystemDailySummary
{
    public double UsedGbSum { get; set; }
    public double UsedGbSumSquares { get; set; }
    public double UsedGbMin { get; set; }
    public double UsedGbMax { get; set; }
}

public sealed class GpuDailySummary : SystemDailySummary
{
    public double TemperatureSum { get; set; }
    public double TemperatureSumSquares { get; set; }
    public double TemperatureMin { get; set; }
    public double TemperatureMax { get; set; }
    public double VramUsageSum { get; set; }
    public double VramUsageSumSquares { get; set; }
    public double VramUsageMin { get; set; }
    public double VramUsageMax { get; set; }
}
