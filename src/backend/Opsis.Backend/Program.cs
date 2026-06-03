using Opsis.Backend;
using Opsis.Backend.Analysis;
using Opsis.Backend.Collectors;

// Configures and starts the .NET generic host, registering Worker as the background service entry point.
var builder = Host.CreateApplicationBuilder(args);
builder.Services.AddHostedService<Worker>();

// DI container creates the object once and reuses that same instance for the entire lifetime of the app.
builder.Services.AddSingleton<ICpuCollector,CpuCollector>();
builder.Services.AddSingleton<CpuAnalyzer>();


var host = builder.Build();
host.Run();
