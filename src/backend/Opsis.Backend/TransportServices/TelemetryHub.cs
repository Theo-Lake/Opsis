using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;
using Opsis.Backend.Management.Policy;
using Opsis.Backend.Models;
using Opsis.Backend.Services;

namespace Opsis.Backend.TransportServices;

public class TelemetryHub : Hub
{
    private const string TelemetryGroup = "telemetry";
    private static readonly ConcurrentDictionary<string, byte> TelemetryViewers = new();
    private readonly MonitoringState _state;
    private readonly IPolicyEngine _policyEngine;
    private readonly RetrainScheduler _retrain;

    public TelemetryHub(MonitoringState state, IPolicyEngine policyEngine, RetrainScheduler retrain)
    {
        _state = state;
        _policyEngine = policyEngine;
        _retrain = retrain;
    }

    public static bool HasTelemetryViewers => !TelemetryViewers.IsEmpty;

    public async Task JoinTelemetry()
    {
        await Groups.AddToGroupAsync(Context.ConnectionId, TelemetryGroup);
        TelemetryViewers.TryAdd(Context.ConnectionId, 0);
    }

    public async Task LeaveTelemetry()
    {
        TelemetryViewers.TryRemove(Context.ConnectionId, out _);
        await Groups.RemoveFromGroupAsync(Context.ConnectionId, TelemetryGroup);
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        TelemetryViewers.TryRemove(Context.ConnectionId, out _);
        await base.OnDisconnectedAsync(exception);
    }

    public static async Task BroadcastAsync(IHubContext<TelemetryHub> context,
        CpuReading cpu, RamReading ram, GpuReading gpu, List<ProcessReading> processes)
    {
        await context.Clients.Group(TelemetryGroup)
            .SendAsync("ReceiveTelemetry", new { cpu, ram, gpu, processes });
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
        await context.Clients.Group(TelemetryGroup).SendAsync("ArgusScatter", new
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

    public Task SetArgusKillAllowed(bool on)
    {
        _state.ArgusKillAllowed = on;
        return Task.CompletedTask;
    }

    public Task SetArgusEnabled(bool on)
    {
        _state.SetArgusEnabled(on);
        if (!on) _policyEngine.ReleaseAll();   // never leave processes frozen behind Argus's back
        return Task.CompletedTask;
    }

    public Task<bool> SetRetrainDays(int days)
    {
        return Task.FromResult(_retrain.SetIntervalDays(days));
    }

    public Task SetWatchdog(bool enabled, int minutes)
    {
        _state.SetWatchdog(enabled, minutes);
        return Task.CompletedTask;
    }

    public Task SetInactiveSuspend(int minutes)
    {
        _state.SetInactiveSuspend(minutes);
        return Task.CompletedTask;
    }

    public async Task SetDbStorageEnabled(bool enabled)
    {
        _state.StorageEnabled = enabled;
        await Clients.All.SendAsync("DatabaseStorageState", new { enabled });
    }

    // Priorities page: ordered app/process targets. The PolicyEngine reads this fresh each Argus
    // tick, so the change takes effect on the next pass.
    public Task SetPriorities(PolicyTarget[] targets)
    {
        _state.SetPriorities(targets);
        return Task.CompletedTask;
    }

    // Priorities page: apps the user marked "never optimize". A runtime extension of the engine's
    // built-in NeverTouch set - Argus diagnoses them but never throttles/suspends/kills them.
    public Task SetExclusions(PolicyTarget[] targets)
    {
        _state.SetExclusions(targets);
        return Task.CompletedTask;
    }
}
