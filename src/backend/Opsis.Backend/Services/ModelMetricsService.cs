using Microsoft.AspNetCore.SignalR;
using Opsis.Backend.TransportServices;

namespace Opsis.Backend.Services;

// Owns the backend's cached copy of the evaluation belonging to the active scorer model.
// Reading this service is always cheap: evaluation itself only runs as part of ML retraining.
public sealed class ModelMetricsService : BackgroundService
{
    private static readonly TimeSpan StartupRetry = TimeSpan.FromSeconds(10);

    private readonly MlEndpoint _ml;
    private readonly IHubContext<TelemetryHub> _hub;
    private readonly ILogger<ModelMetricsService> _logger;
    private readonly object _lock = new();
    private ModelEvaluationMetrics? _current;

    public ModelMetricsService(
        MlEndpoint ml,
        IHubContext<TelemetryHub> hub,
        ILogger<ModelMetricsService> logger)
    {
        _ml = ml;
        _hub = hub;
        _logger = logger;
    }

    public ModelEvaluationMetrics? Snapshot()
    {
        lock (_lock) return _current;
    }

    // Called after retraining and during startup. A failed refresh preserves the last valid cached
    // value; the scorer itself rejects stale model/evaluation pairs before returning anything.
    public async Task<bool> RefreshAsync(CancellationToken cancellationToken = default)
    {
        var metrics = await _ml.GetModelMetricsAsync(cancellationToken);
        if (metrics is null) return false;

        lock (_lock) _current = metrics;
        await _hub.Clients.All.SendAsync("ModelMetrics", metrics, cancellationToken);
        _logger.LogInformation(
            "Loaded model validation accuracy {Accuracy:F2}% evaluated at {EvaluatedAt}",
            metrics.BalancedAccuracy,
            metrics.EvaluatedAtUtc);
        return true;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // The backend commonly starts before the Python scorer. Retry only until the first valid
        // model/evaluation pair is cached; later retrains explicitly call RefreshAsync.
        while (!stoppingToken.IsCancellationRequested)
        {
            if (await RefreshAsync(stoppingToken)) return;
            try
            {
                await Task.Delay(StartupRetry, stoppingToken);
            }
            catch (OperationCanceledException)
            {
                return;
            }
        }
    }

    public void MapEndpoint(WebApplication app)
    {
        app.MapGet("/api/argus/model-metrics", () =>
        {
            var metrics = Snapshot();
            return metrics is null ? Results.NoContent() : Results.Ok(metrics);
        });
    }
}
