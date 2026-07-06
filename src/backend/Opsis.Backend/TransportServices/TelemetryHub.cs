using Microsoft.AspNetCore.SignalR;
using Opsis.Backend.Management.Policy;
using Opsis.Backend.Models;

namespace Opsis.Backend.TransportServices;

public class TelemetryHub : Hub
{
    private readonly MonitoringState _state;
    private readonly IPolicyEngine _policyEngine;

    public TelemetryHub(MonitoringState state, IPolicyEngine policyEngine)
    {
        _state = state;
        _policyEngine = policyEngine;
    }

    public static async Task BroadcastAsync(IHubContext<TelemetryHub> context,
        CpuReading cpu, RamReading ram, GpuReading gpu, List<ProcessReading> processes)
    {
        await context.Clients.All.SendAsync("ReceiveTelemetry", new { cpu, ram, gpu, processes });
    }

    // Per-tick isolation-forest scatter: one point per process, plotted on (cpu_z, ram_z), plus
    // headline stats. Feeds the Argus IsolationForest graph on the frontend.
    public static async Task BroadcastArgusScatterAsync(IHubContext<TelemetryHub> context,
        List<ProcessDiagnosis> diagnosis)
    {
        var points = diagnosis.Select(d => new
        {
            pid = d.Pid,
            name = d.Name,
            x = d.CpuZ,
            y = d.RamZ,
            anomaly = d.Anomaly,
        });
        await context.Clients.All.SendAsync("ArgusScatter", new
        {
            points,
            trees = 300,                                   // n_estimators in train_model.py
            found = diagnosis.Count(d => d.Anomaly),
            watched = diagnosis.Count,
        });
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

    public Task SetSafeMode(bool on)
    {
        _state.SafeMode = on;
        return Task.CompletedTask;
    }

    public Task SetArgusEnabled(bool on)
    {
        _state.ArgusEnabled = on;
        if (!on) _policyEngine.ReleaseAll();   // never leave processes frozen behind Argus's back
        return Task.CompletedTask;
    }
}
