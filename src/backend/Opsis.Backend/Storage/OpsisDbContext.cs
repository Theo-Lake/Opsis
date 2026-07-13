using Opsis.Backend.Storage.Entities;
namespace Opsis.Backend.Storage;
using Microsoft.EntityFrameworkCore;

public class OpsisDbContext : DbContext
{
    public DbSet<CpuData> CpuReadings { get; set; }
    public DbSet<RamData> RamReadings { get; set; }
    public DbSet<GpuData> GpuReadings { get; set; }
    public DbSet<ProcessData> ProcessReadings { get; set; }
    public DbSet<ProcessDailySummary> ProcessDailySummaries { get; set; }
    public DbSet<CpuDailySummary> CpuDailySummaries { get; set; }
    public DbSet<RamDailySummary> RamDailySummaries { get; set; }
    public DbSet<GpuDailySummary> GpuDailySummaries { get; set; }
    public DbSet<DatabaseOptimizationState> DatabaseOptimizationStates { get; set; }
    public DbSet<DatabaseOptimizationDay> DatabaseOptimizationDays { get; set; }
    public DbSet<ArgusActionDaily> ArgusActionDaily { get; set; }

    public OpsisDbContext(DbContextOptions<OpsisDbContext> options) : base(options) { }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<SystemDailySummary>().UseTpcMappingStrategy();
        // TPC hierarchy: the key must be configured on the ROOT type, not the derived ones - the
        // derived tables inherit these key columns.
        modelBuilder.Entity<SystemDailySummary>().HasKey(x => new { x.Day, x.ArgusEnabled });
        modelBuilder.Entity<CpuDailySummary>().ToTable("CpuDailySummaries");
        modelBuilder.Entity<RamDailySummary>().ToTable("RamDailySummaries");
        modelBuilder.Entity<GpuDailySummary>().ToTable("GpuDailySummaries");
        modelBuilder.Entity<ProcessDailySummary>()
            .HasKey(x => new { x.Day, x.Name, x.Path, x.ArgusEnabled });
        modelBuilder.Entity<DatabaseOptimizationDay>().HasKey(x => x.Day);
        modelBuilder.Entity<ArgusActionDaily>()
            .HasKey(x => new { x.Day, x.ProcessName, x.ActionType });
    }
}
