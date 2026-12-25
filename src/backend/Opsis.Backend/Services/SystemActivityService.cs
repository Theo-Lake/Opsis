using Microsoft.AspNetCore.SignalR;
using Opsis.Backend.TransportServices;

namespace Opsis.Backend.Services;

// Heavy exclusive operations that the monitoring loop must stand down for (DB contention / a busy
// scorer). While one is active the Worker skips its ticks, and the frontend pill reflects the state.
public enum SystemActivity
{
    Idle,
    DeletingDatabase,
    OptimizingDatabase,
    Retraining,
}

// Single source of truth for "is the engine standing down, and why". Readers (Worker) poll IsBusy;
// setters push the change live over SignalR so the TopBar pill updates without a telemetry tick
// (the Worker is paused during these, so telemetry stops flowing).
public class SystemActivityService
{
    private readonly IHubContext<TelemetryHub> _hub;
    private int _activity = (int)SystemActivity.Idle;

    public SystemActivityService(IHubContext<TelemetryHub> hub) => _hub = hub;

    public SystemActivity Current => (SystemActivity)Volatile.Read(ref _activity);
    public bool IsBusy => Current != SystemActivity.Idle;

    // SystemOperationCoordinator is the sole caller; keeping this internal prevents future
    // operations from bypassing cross-operation serialization.
    internal async Task SetAsync(SystemActivity activity)
    {
        Volatile.Write(ref _activity, (int)activity);
        await _hub.Clients.All.SendAsync("SystemActivity", new { activity = Token(activity) });
    }

    // Lowercase token the frontend maps to a pill state/colour.
    public static string Token(SystemActivity activity) => activity switch
    {
        SystemActivity.DeletingDatabase => "deleting",
        SystemActivity.OptimizingDatabase => "optimizing",
        SystemActivity.Retraining => "retraining",
        _ => "idle",
    };
}
