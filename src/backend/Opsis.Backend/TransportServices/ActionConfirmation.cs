using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;

namespace Opsis.Backend.TransportServices;

// Confirmation broker only - it never executes actions. ProcessManager awaits RequestAsync and
// runs (or skips) its own action based on the user's answer.
public class ActionConfirmation
{
    // After this long unanswered, a request is auto-denied and the frontend is told, so parked
    // tasks don't pile up and the pid-dedupe doesn't block that process's popups forever.
    private static readonly TimeSpan Expiry = TimeSpan.FromMinutes(10);

    private readonly ILogger<ActionConfirmation> _logger;
    private readonly IHubContext<TelemetryHub> _hub;
    private readonly ConcurrentDictionary<Guid, (TaskCompletionSource<bool> tcs, int pid)> _pending = new();

    public ActionConfirmation(ILogger<ActionConfirmation> logger, IHubContext<TelemetryHub> hub)
    {
        _logger = logger;
        _hub = hub;
    }

    // PUSH a popup to the frontend over SignalR; the returned Task completes when the user answers.
    public Task<bool> RequestAsync(string decision, int pid, string reason)
    {
        if (_pending.Values.Any(p => p.pid == pid))
            return Task.FromResult(false);             // popup already up for this process - skip

        var actionId = Guid.NewGuid();
        var tcs = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        _pending[actionId] = (tcs, pid);
        _hub.Clients.All.SendAsync("ConfirmAction", new { actionId, pid, decision, reason });
        _logger.LogInformation("Awaiting confirmation for {Decision} on {Pid}", decision, pid);
        _ = ExpireAfterAsync(actionId);
        return tcs.Task;
    }

    // Auto-deny if the user never answers. TryRemove fails when it was already resolved -> no-op.
    private async Task ExpireAfterAsync(Guid actionId)
    {
        await Task.Delay(Expiry);
        if (!_pending.TryRemove(actionId, out var p)) return;
        p.tcs.TrySetResult(false);
        _ = _hub.Clients.All.SendAsync("ActionExpired", new { actionId });
        _logger.LogInformation("Action {ActionId} auto-denied after {Minutes} min unanswered", actionId, Expiry.TotalMinutes);
    }

    // RECEIVE the user's answer - the frontend POSTs here on Apply/Dismiss.
    public void MapEndpoint(WebApplication app)
    {
        app.MapPost("/api/argus/confirm/{actionId}", (Guid actionId, bool approved) =>
        {
            if (!_pending.TryRemove(actionId, out var p)) return Results.NotFound();
            p.tcs.TrySetResult(approved);              // wakes the awaiting AIautomation call
            _logger.LogInformation("Action {ActionId} {Result}", actionId, approved ? "approved" : "denied");
            return Results.Ok();
        });
    }
}
