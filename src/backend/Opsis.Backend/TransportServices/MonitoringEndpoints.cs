using Opsis.Backend.Services;

namespace Opsis.Backend.TransportServices;

public static class MonitoringEndpoints
{
    public static void MapMonitoringEndpoints(this WebApplication app)
    {
        app.MapGet("/api/monitoring/state", (MonitoringState state, SystemActivityService activity) =>
            Results.Json(new
            {
                isRunning = state.IsRunning,
                safeMode = state.SafeMode,
                argusEnabled = state.ArgusEnabled,
                storageEnabled = state.StorageEnabled,
                watchdogEnabled = state.WatchdogEnabled,
                watchdogMinutes = state.WatchdogMinutes,
                activity = SystemActivityService.Token(activity.Current),
            }));
    }
}
