using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using Opsis.Backend.TransportServices;

namespace Opsis.Backend.Services;

// Watches the user-set retrain interval and, when it elapses, tells the scorer to retrain +
// hot-reload (POST /retrain). The interval comes from Settings (SetRetrainDays over SignalR);
// lastRetrainAt is persisted to disk so the countdown survives restarts. Both are exposed at
// /api/argus/retrain-schedule and pushed live ("RetrainSchedule") so the Settings countdown
// reflects real retrains.
public class RetrainScheduler : BackgroundService
{
    private static readonly TimeSpan IntervalLockWindow = TimeSpan.FromMinutes(5);
    private const string ScorerRetrainUrl = "http://127.0.0.1:8077/retrain";
    private static readonly TimeSpan CheckEvery = TimeSpan.FromMinutes(5);
    private static readonly string StatePath =
        Path.Combine(Directory.GetCurrentDirectory(), "retrain_schedule.json");

    private readonly ILogger<RetrainScheduler> _logger;
    private readonly IHttpClientFactory _httpFactory;
    private readonly IHubContext<TelemetryHub> _hub;
    private readonly SystemOperationCoordinator _operations;
    private readonly ModelMetricsService _modelMetrics;

    private readonly object _lock = new();
    private int _intervalDays = 4;
    private DateTime _lastRetrainAt = DateTime.UtcNow;
    private bool _running;   // a retrain POST is in flight

    public RetrainScheduler(ILogger<RetrainScheduler> logger, IHttpClientFactory httpFactory,
        IHubContext<TelemetryHub> hub, SystemOperationCoordinator operations,
        ModelMetricsService modelMetrics)
    {
        _logger = logger;
        _httpFactory = httpFactory;
        _hub = hub;
        _operations = operations;
        _modelMetrics = modelMetrics;
        Load();
    }

    // Called from the frontend (Settings stepper) via TelemetryHub.SetRetrainDays.
    public bool SetIntervalDays(int days)
    {
        days = Math.Clamp(days, 1, 30);
        lock (_lock)
        {
            if (IsIntervalLockedUnsafe()) return false;
            if (_intervalDays == days) return true;
            // Moving the interval backwards must never schedule a retrain in the past.
            if (_lastRetrainAt.AddDays(days) < DateTime.UtcNow) return false;
            _intervalDays = days;
            Save();
        }
        Broadcast();
        return true;
    }

    private bool IsIntervalLockedUnsafe() =>
        _running || _lastRetrainAt.AddDays(_intervalDays) - DateTime.UtcNow < IntervalLockWindow;

    public object Snapshot()
    {
        lock (_lock)
        {
            return new
            {
                intervalDays = _intervalDays,
                lastRetrainAt = DateTime.SpecifyKind(_lastRetrainAt, DateTimeKind.Utc),
                nextRetrainAt = DateTime.SpecifyKind(_lastRetrainAt.AddDays(_intervalDays), DateTimeKind.Utc),
                isRetraining = _running,
                intervalLocked = IsIntervalLockedUnsafe(),
            };
        }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Give the scorer a moment to come up before the first check.
        try { await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken); } catch { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                if (IsDue()) await RetrainAsync(stoppingToken);
            }
            catch (Exception e)
            {
                _logger.LogWarning(e, "Retrain check failed");
            }
            try { await Task.Delay(CheckEvery, stoppingToken); } catch { break; }
        }
    }

    private bool IsDue()
    {
        lock (_lock)
        {
            return !_running && DateTime.UtcNow - _lastRetrainAt >= TimeSpan.FromDays(_intervalDays);
        }
    }

    // Ask the scorer to retrain + reload. On success, reset the clock and tell the frontend.
    private async Task RetrainAsync(CancellationToken ct)
    {
        lock (_lock)
        {
            if (_running) return;
            _running = true;
        }
        Broadcast();
        try
        {
            // Manual and scheduled retrains both queue naturally behind database maintenance.
            await using var operation = await _operations.AcquireAsync(
                SystemActivity.Retraining, ct);
            _logger.LogInformation("Retrain due - asking the scorer to retrain + reload");
            var client = _httpFactory.CreateClient();
            client.Timeout = TimeSpan.FromMinutes(15);   // training runs inside this request
            var resp = await client.PostAsync(ScorerRetrainUrl, null, ct);
            if (resp.IsSuccessStatusCode)
            {
                lock (_lock) { _lastRetrainAt = DateTime.UtcNow; Save(); }
                _logger.LogInformation("Retrain complete - model reloaded");
                await _modelMetrics.RefreshAsync(ct);
                Broadcast();
            }
            else
            {
                _logger.LogWarning("Scorer retrain returned {Status}", resp.StatusCode);
            }
        }
        finally
        {
            lock (_lock) { _running = false; }
            Broadcast();
        }
    }

    private record State(int IntervalDays, DateTime LastRetrainAt);

    private void Load()
    {
        try
        {
            if (!File.Exists(StatePath)) { Save(); return; }
            var s = JsonSerializer.Deserialize<State>(File.ReadAllText(StatePath));
            if (s is null) return;
            _intervalDays = Math.Clamp(s.IntervalDays, 1, 30);
            _lastRetrainAt = DateTime.SpecifyKind(s.LastRetrainAt, DateTimeKind.Utc);
        }
        catch (Exception e)
        {
            _logger.LogWarning(e, "Could not read retrain schedule; using defaults");
        }
    }

    private void Save()
    {
        try
        {
            File.WriteAllText(StatePath, JsonSerializer.Serialize(new State(_intervalDays, _lastRetrainAt)));
        }
        catch (Exception e)
        {
            _logger.LogWarning(e, "Could not persist retrain schedule");
        }
    }

    private void Broadcast() => _ = _hub.Clients.All.SendAsync("RetrainSchedule", Snapshot());

    public void MapEndpoint(WebApplication app)
    {
        app.MapGet("/api/argus/retrain-schedule", () => Results.Ok(Snapshot()));
        // Manual "retrain now" trigger - fire-and-forget (guarded against overlapping runs).
        app.MapPost("/api/argus/retrain-now", () =>
        {
            _ = RetrainAsync(CancellationToken.None);
            return Results.Accepted();
        });
    }
}
