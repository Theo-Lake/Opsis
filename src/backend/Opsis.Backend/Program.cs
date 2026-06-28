using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Opsis.Backend;
using Opsis.Backend.Analysis;
using Opsis.Backend.Collectors;
using Opsis.Backend.Collectors.CPU;
using Opsis.Backend.Collectors.GPU;
using Opsis.Backend.Collectors.Processes;
using Opsis.Backend.Collectors.RAM;
using Opsis.Backend.Management;
using Opsis.Backend.Services;
using Opsis.Backend.Storage;
using Opsis.Backend.TransportServices;

var builder = WebApplication.CreateBuilder(args);
builder.Logging.AddFilter("Microsoft.EntityFrameworkCore", LogLevel.Warning);

builder.Services.AddSingleton<MonitoringState>();
builder.Services.AddHostedService<Worker>();

builder.Services.AddSingleton<LhmComputer>();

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

builder.Services.AddSingleton<IProcessManager, ProcessManager>();

builder.Services.AddDbContextFactory<OpsisDbContext>(options =>
    options.UseSqlite("Data Source=opsis.db"));
builder.Services.AddSingleton<IStorageService, StorageService>();

builder.Services.AddSignalR()
    .AddJsonProtocol(options =>
        options.PayloadSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase);

builder.Services.ConfigureHttpJsonOptions(options =>
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));

builder.Services.AddCors(options =>
    options.AddPolicy("TauriOrigin", policy =>
        policy.WithOrigins("http://localhost:1420")
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials()));

var app = builder.Build();

app.Urls.Add("http://localhost:5000");
app.UseCors("TauriOrigin");
app.MapHub<TelemetryHub>("/telemetry");

app.MapCpuEndpoints();
app.MapRamEndpoints();
app.MapGpuEndpoints();
app.MapProcessEndpoints();
app.MapMonitoringEndpoints();

app.Run();
