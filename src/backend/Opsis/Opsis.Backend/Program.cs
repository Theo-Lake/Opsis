using Opsis.Backend;

// This builds host, and registers worker class to run in background.
var builder = Host.CreateApplicationBuilder(args);
builder.Services.AddHostedService<Worker>();

//http factory to inject and dispose when needed
builder.Services.AddHttpClient<Worker>();

var host = builder.Build();
host.Run();
