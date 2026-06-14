using Microsoft.AspNetCore.SignalR;
using Opsis.Backend.Models;

namespace Opsis.Backend.TransportServices;

public class TelemetryHub : Hub
{
    private readonly MonitoringState _state;

    public TelemetryHub(MonitoringState state)
    {
        _state = state;
    }

    public static async Task BroadcastAsync(IHubContext<TelemetryHub> context,
        CpuReading cpu, RamReading ram, GpuReading gpu, List<ProcessReading> processes)
    {
        await context.Clients.All.SendAsync("ReceiveTelemetry", new { cpu, ram, gpu, processes });
    }

    public Task StopMonitoring()
    {
        _state.IsRunning = false;
        return Task.CompletedTask;
    }

    public Task StartMonitoring()
    {
        _state.IsRunning = true;
        return Task.CompletedTask;
    }
}
