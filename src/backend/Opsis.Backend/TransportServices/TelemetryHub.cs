using Microsoft.AspNetCore.SignalR;
using Opsis.Backend.Models;

namespace Opsis.Backend.TransportServices;

// SignalR hub — frontend connects to /telemetry and receives live readings pushed from Worker.
public class TelemetryHub : Hub
{
    // Called by Worker each tick to broadcast readings to all connected frontend clients.
    public static async Task BroadcastAsync(IHubContext<TelemetryHub> context,
        CpuReading cpu, RamReading ram, GpuReading gpu, List<ProcessReading> processes)
    {
        await context.Clients.All.SendAsync("ReceiveTelemetry", new
        {
            cpu,
            ram,
            gpu,
            processes
        });
    }
}
