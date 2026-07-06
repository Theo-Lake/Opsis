using Microsoft.AspNetCore.SignalR;
using Opsis.Backend.TransportServices;

namespace Opsis.Backend.Services;

// Impact counters behind the Argus stat cards. Every intervention that helps performance is
// tallied here and pushed live ("ArgusMetrics" over SignalR). Counters reset when the calendar
// day rolls over, so "Actions Today" stays honest. In-memory only - a restart starts the day fresh.
public class ArgusMetrics
{
    // Held-out precision of the current detector, as measured by evaluate.py. Isolation Forest is
    // unsupervised, so there's no live accuracy to read - update this constant when you retrain.
    public const double ModelAccuracy = 99.5;

    private readonly IHubContext<TelemetryHub> _hub;
    private readonly object _lock = new();

    private DateOnly _day = DateOnly.FromDateTime(DateTime.Now);
    private int _actions;
    private double _ramReclaimedMb;
    private int _spikesCaught;

    public ArgusMetrics(IHubContext<TelemetryHub> hub)
    {
        _hub = hub;
    }

    // One Argus intervention on a process.
    //   predicted       - the ML caught it while the spike was still building (the pre-emptive win)
    //   ramFreedMb       - the process's footprint, counted only when this action froze it
    //   newIntervention  - first rung on this process (not an escalation), so a spike is counted
    //                      once per episode instead of once per rung.
    public void RecordAction(bool predicted, double ramFreedMb, bool newIntervention)
    {
        lock (_lock)
        {
            RollDayIfNeeded();
            _actions++;
            _ramReclaimedMb += ramFreedMb;
            if (predicted && newIntervention) _spikesCaught++;
        }
        _ = _hub.Clients.All.SendAsync("ArgusMetrics", Snapshot());
    }

    public object Snapshot()
    {
        lock (_lock)
        {
            RollDayIfNeeded();
            return new
            {
                actionsToday = _actions,
                ramReclaimedMb = _ramReclaimedMb,
                spikesCaught = _spikesCaught,
                accuracy = ModelAccuracy,
            };
        }
    }

    private void RollDayIfNeeded()
    {
        var today = DateOnly.FromDateTime(DateTime.Now);
        if (today == _day) return;
        _day = today;
        _actions = 0;
        _ramReclaimedMb = 0;
        _spikesCaught = 0;
    }

    public void MapEndpoint(WebApplication app)
    {
        app.MapGet("/api/argus/metrics", () => Results.Ok(Snapshot()));
    }
}
