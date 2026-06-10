using Opsis.Backend.Storage.Entities;
namespace Opsis.Backend.Storage;
using Microsoft.EntityFrameworkCore;

public class OpsisDbContext : DbContext
{
    public DbSet<CpuData> CpuReadings { get; set; }
    public DbSet<RamData> RamReadings { get; set; }
    public DbSet<GpuData> GpuReadings { get; set; }
    public DbSet<ProcessData> ProcessReadings { get; set; }

    public OpsisDbContext(DbContextOptions<OpsisDbContext> options) : base(options) { }
}