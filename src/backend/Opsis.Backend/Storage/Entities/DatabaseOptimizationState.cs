namespace Opsis.Backend.Storage.Entities;

public sealed class DatabaseOptimizationState
{
    public int Id { get; set; }
    public string Status { get; set; } = "idle";
    public DateTime? StartedAt { get; set; }
    public DateTime? CompletedAt { get; set; }
    public string? CurrentDay { get; set; }
    public int DaysProcessed { get; set; }
    public long RowsDeleted { get; set; }
    public string? Error { get; set; }
}

public sealed class DatabaseOptimizationDay
{
    public string Day { get; set; } = "";
    public DateTime CompletedAt { get; set; }
    public long RowsDeleted { get; set; }
}
