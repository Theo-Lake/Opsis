using Microsoft.EntityFrameworkCore;
using Opsis.Backend;
using Opsis.Backend.Analysis;
using Opsis.Backend.Collectors.CPU;
using Opsis.Backend.Collectors.GPU;
using Opsis.Backend.Collectors.Processes;
using Opsis.Backend.Collectors.RAM;
using Opsis.Backend.Services;
using Opsis.Backend.Storage;
using Opsis.Backend.TransportServices;

var builder = WebApplication.CreateBuilder(args);
builder.Logging.AddFilter("Microsoft.EntityFrameworkCore", LogLevel.Warning);

builder.Services.AddHostedService<Worker>();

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

// SignalR for real-time telemetry push to frontend
builder.Services.AddSignalR();

var app = builder.Build();

app.MapHub<TelemetryHub>("/telemetry");

app.Run();
