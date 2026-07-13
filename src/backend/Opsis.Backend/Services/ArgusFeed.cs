using Microsoft.AspNetCore.SignalR;
using Opsis.Backend.Models;
using Opsis.Backend.TransportServices;

namespace Opsis.Backend.Services;

// The Argus activity feed: pushes each event to the frontend live ("ArgusActivity" over SignalR)
// and keeps the last CAPACITY events so the feed isn't empty after a page reload.
public class ArgusFeed
{
    private const int CAPACITY = 10;

    private readonly IHubContext<TelemetryHub> _hub;
    private readonly Queue<ArgusEvent> _recent = new();
    private readonly object _lock = new();

    public ArgusFeed(IHubContext<TelemetryHub> hub)
    {
        _hub = hub;
    }

    public void Push(
        string title,
        string detail,
        string kind,
        string? processName = null,
        int? durationMinutes = null)
    {
        var evt = new ArgusEvent(
            title,
            detail,
            kind,
            DateTime.UtcNow,
            processName,
            durationMinutes);

        lock (_lock)
        {
            _recent.Enqueue(evt);
            if (_recent.Count > CAPACITY) _recent.Dequeue();   // oldest falls off
        }

        _ = _hub.Clients.All.SendAsync("ArgusActivity", evt);
    }

    // Backlog for page load - newest first, ready to render top-down.
    public List<ArgusEvent> Recent()
    {
        lock (_lock)
        {
            return _recent.Reverse().ToList();
        }
    }

    public void MapEndpoint(WebApplication app)
    {
        app.MapGet("/api/argus/activity", () => Results.Ok(Recent()));
    }
}
