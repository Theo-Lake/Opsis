using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Opsis.Backend;
using Opsis.Backend.Analysis;
using Opsis.Backend.Collectors;
using Opsis.Backend.Collectors.CPU;
using Opsis.Backend.Collectors.GPU;
using Opsis.Backend.Collectors.Processes;
using Opsis.Backend.Collectors.RAM;
using Opsis.Backend.Services;
using Opsis.Backend.Storage;
using Opsis.Backend.TransportServices;

var builder = WebApplication.CreateBuilder(args);
builder.Logging.AddFilter("Microsoft.EntityFrameworkCore", LogLevel.Warning);

builder.Services.AddSingleton<MonitoringState>();
builder.Services.AddHostedService<Worker>();

// Shared LibreHardwareMonitor instance — one kernel driver load for both CPU and GPU collectors.
builder.Services.AddSingleton<LhmComputer>();

// DI container creates the object once and reuses that same instance for the entire lifetime of the app.
builder.Services.AddSingleton<ICpuCollector, CpuCollector>();
builder.Services.AddSingleton<CpuAnalyzer>();
builder.Services.AddSingleton<CpuService>();

builder.Services.AddSingleton<ProcessCache>();
builder.Services.AddSingleton<IProcessCollector, ProcessCollector>();
builder.Services.AddSingleton<ProcessAnalyzer>();
builder.Services.AddSingleton<ProcessService>();
builder.Services.AddHostedService<ProcessCollectionService>();

builder.Services.AddSingleton<IRamCollector, RamCollector>();
builder.Services.AddSingleton<RamAnalyzer>();
builder.Services.AddSingleton<RamService>();

builder.Services.AddSingleton<IGpuCollector, GpuCollector>();
builder.Services.AddSingleton<GpuAnalyzer>();
builder.Services.AddSingleton<GpuService>();

// DbContextFactory lets the singleton StorageService create a new context per save operation
builder.Services.AddDbContextFactory<OpsisDbContext>(options =>
    options.UseSqlite("Data Source=opsis.db"));
builder.Services.AddSingleton<IStorageService, StorageService>();

// SignalR for real-time telemetry push to frontend.
// Force camelCase so the JSON keys match idiomatic TypeScript on the frontend.
builder.Services.AddSignalR()
    .AddJsonProtocol(options =>
        options.PayloadSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase);

// Only allow the Tauri frontend to connect — blocks other local websites from accessing telemetry
builder.Services.AddCors(options =>
    options.AddPolicy("TauriOrigin", policy =>
        policy.WithOrigins("http://localhost:1420")
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials()));

var app = builder.Build();

// Bind to localhost only — prevents other devices on the network from connecting
app.Urls.Add("http://localhost:5000");

app.UseCors("TauriOrigin");
app.MapHub<TelemetryHub>("/telemetry");

// History endpoints — newest first, optional limit (defaults to all records).
app.MapGet("/api/history/cpu", async (IDbContextFactory<OpsisDbContext> factory, int? limit) =>
{
    await using var db = await factory.CreateDbContextAsync();
    var query = db.CpuReadings.OrderByDescending(r => r.Timestamp);
    var data = limit.HasValue ? await query.Take(limit.Value).ToListAsync() : await query.ToListAsync();
    return data;
});

app.MapGet("/api/history/ram", async (IDbContextFactory<OpsisDbContext> factory, int? limit) =>
{
    await using var db = await factory.CreateDbContextAsync();
    var query = db.RamReadings.OrderByDescending(r => r.Timestamp);
    var data = limit.HasValue ? await query.Take(limit.Value).ToListAsync() : await query.ToListAsync();
    return data;
});

app.MapGet("/api/history/gpu", async (IDbContextFactory<OpsisDbContext> factory, int? limit) =>
{
    await using var db = await factory.CreateDbContextAsync();
    var query = db.GpuReadings.OrderByDescending(r => r.Timestamp);
    var data = limit.HasValue ? await query.Take(limit.Value).ToListAsync() : await query.ToListAsync();
    return data;
});

app.MapGet("/api/history/processes", async (IDbContextFactory<OpsisDbContext> factory, int? limit) =>
{
    await using var db = await factory.CreateDbContextAsync();
    var query = db.ProcessReadings.OrderByDescending(r => r.Timestamp);
    var data = limit.HasValue ? await query.Take(limit.Value).ToListAsync() : await query.ToListAsync();
    return data;
});

app.Run();
