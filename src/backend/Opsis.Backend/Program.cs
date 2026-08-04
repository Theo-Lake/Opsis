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
using Opsis.Backend.Management.Policy;
using Opsis.Backend.Services;
using Opsis.Backend.Storage;
using Opsis.Backend.TransportServices;

var builder = WebApplication.CreateBuilder(args);
var opsisDataDirectory = Environment.GetEnvironmentVariable("OPSIS_DATA_DIR");
if (string.IsNullOrWhiteSpace(opsisDataDirectory))
{
    opsisDataDirectory = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "Opsis");
}
Directory.CreateDirectory(opsisDataDirectory);
var databasePath = Path.Combine(opsisDataDirectory, "opsis.db");
builder.Logging.AddFilter("Microsoft.EntityFrameworkCore", LogLevel.Warning);
builder.Logging.AddFilter("System.Net.Http.HttpClient", LogLevel.Warning); // silence per-request info + failure stack spam

builder.Services.AddSingleton<MonitoringState>();
builder.Services.AddHostedService<Worker>();

builder.Services.AddSingleton<LhmComputer>();
builder.Services.AddHostedService<LhmRefreshService>(); // sensor refresh off the tick path (~500ms of driver calls)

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

builder.Services.AddSingleton<ActionConfirmation>();
builder.Services.AddSingleton<ArgusFeed>();
builder.Services.AddSingleton<ArgusMetrics>();
builder.Services.AddSingleton<ModelMetricsService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<ModelMetricsService>());
builder.Services.AddSingleton<ArgusActionHistory>();
builder.Services.AddSingleton<SystemActivityService>();
builder.Services.AddSingleton<SystemOperationCoordinator>();
builder.Services.AddSingleton<DbStatsService>();
builder.Services.AddSingleton<AlphaReportService>();
builder.Services.AddSingleton<DatabaseOptimizationService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<DatabaseOptimizationService>());
builder.Services.AddSingleton<IProcessManager, ProcessManager>();

builder.Services.AddHttpClient<MlEndpoint>();
builder.Services.AddSingleton<IPolicyEngine,PolicyEngine>();

// Retrain scheduler: singleton (so the hub + endpoint can reach it) that also runs as a hosted service.
builder.Services.AddSingleton<RetrainScheduler>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<RetrainScheduler>());

builder.Services.AddSingleton<SqlitePragmaConnectionInterceptor>();
builder.Services.AddDbContextFactory<OpsisDbContext>((services, options) =>
    options.UseSqlite($"Data Source={databasePath}")
        .AddInterceptors(services.GetRequiredService<SqlitePragmaConnectionInterceptor>()));
builder.Services.AddSingleton<IStorageService, StorageService>();

builder.Services.AddSignalR()
    .AddJsonProtocol(options =>
        options.PayloadSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase);

builder.Services.ConfigureHttpJsonOptions(options =>
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));

builder.Services.AddCors(options =>
    options.AddPolicy("TauriOrigin", policy =>
        policy.WithOrigins("http://localhost:1420", "http://tauri.localhost", "https://tauri.localhost")
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials()));

var app = builder.Build();

// A fresh install starts with an empty database — create the model schema first, otherwise the
// idempotent top-ups below reference tables that don't exist yet. No-op when tables already exist.
using (var db = app.Services.GetRequiredService<IDbContextFactory<OpsisDbContext>>().CreateDbContext())
{
    db.Database.EnsureCreated();
}

// Ensure the ArgusEnabled label column exists on the telemetry tables (idempotent) before the
// collector starts inserting, so every row can be split into with-Argus vs non-Argus for Analytics.
SchemaEnsurer.EnsureArgusLabel(app.Services.GetRequiredService<IDbContextFactory<OpsisDbContext>>());
SchemaEnsurer.EnsureDatabaseMaintenance(app.Services.GetRequiredService<IDbContextFactory<OpsisDbContext>>());

app.Urls.Add("http://localhost:5000");
app.UseCors("TauriOrigin");
app.MapHub<TelemetryHub>("/telemetry");

app.MapCpuEndpoints();
app.MapRamEndpoints();
app.MapGpuEndpoints();
app.MapProcessEndpoints();
app.MapMonitoringEndpoints();
app.MapAnalyticsEndpoints();
app.MapRiskEndpoints();
app.MapHealthEndpoints();
app.DeleteDb();
app.OptimizeDb();
app.Services.GetRequiredService<ActionConfirmation>().MapEndpoint(app);
app.Services.GetRequiredService<ArgusFeed>().MapEndpoint(app);
app.Services.GetRequiredService<ArgusMetrics>().MapEndpoint(app);
app.Services.GetRequiredService<ModelMetricsService>().MapEndpoint(app);
app.Services.GetRequiredService<RetrainScheduler>().MapEndpoint(app);
app.Services.GetRequiredService<AlphaReportService>().MapEndpoint(app);
app.MapGet("/api/argus/managed-processes", async (IPolicyEngine engine) =>
    Results.Ok(await engine.SnapshotManagedAsync()));
app.MapPost("/api/argus/managed-processes/{pid:int}/release", async (int pid, IPolicyEngine engine) =>
{
    await engine.ReleaseAndForgiveAsync(pid);
    return Results.Ok();
});

var dbStats = app.Services.GetRequiredService<DbStatsService>();
dbStats.MapEndpoint(app);
dbStats.Warm();   // pre-compute the Database-page stats so the first load is instant

app.Run();
