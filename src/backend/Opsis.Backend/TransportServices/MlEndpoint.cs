using System.Net.Http.Json;
using Microsoft.Extensions.Logging;
using Opsis.Backend.Models;

namespace Opsis.Backend.TransportServices;

public sealed record ModelEvaluationMetrics(
    double BalancedAccuracy,
    double Recall,
    double FalseAlarmRate,
    double PrecisionAtOnePercentPrevalence,
    double PredictiveRate,
    double GradualLeakPredictiveRate,
    int NormalSamples,
    int AnomalySamples,
    DateTime EvaluatedAtUtc,
    string ModelArtifactSha256,
    string Basis);

public sealed record ModelMetricsProbe(
    bool ScorerReachable,
    string Status,
    string? Reason,
    ModelEvaluationMetrics? Metrics);

public class MlEndpoint
{
    // After a failure, don't re-attempt for this long - a dead scorer would otherwise cost a
    // full failed-connect (~2s) on EVERY tick and drag the whole telemetry loop down.
    private static readonly TimeSpan RetryAfter = TimeSpan.FromSeconds(15);

    private readonly HttpClient _http;
    private readonly ILogger<MlEndpoint> _logger;
    private DateTime _downUntil = DateTime.MinValue;

    public MlEndpoint(HttpClient http, ILogger<MlEndpoint> logger)
    {
        _http = http;
        _http.Timeout = TimeSpan.FromSeconds(2);   // cap the worst case; localhost scoring is ~ms
        _logger = logger;
    }

    public async Task<List<ProcessDiagnosis>> ScoreAsync(MlScoreRequest request)
    {
        if (DateTime.UtcNow < _downUntil) return new();   // scorer known down - skip quietly

        try
        {
            _logger.LogDebug("Argus scoring {Count} processes", request.Processes.Count);
            var resp = await _http.PostAsJsonAsync("http://127.0.0.1:8077/score", request);
            resp.EnsureSuccessStatusCode();
            return await resp.Content.ReadFromJsonAsync<List<ProcessDiagnosis>>() ?? new();
        }
        catch (Exception e)
        {
            _downUntil = DateTime.UtcNow.Add(RetryAfter);
            _logger.LogWarning("ML scorer unreachable ({Message}) - retrying in {Seconds}s",
                e.Message, RetryAfter.TotalSeconds);
            return new();   // graceful degrade: empty list = take no action
        }
    }

    public async Task<ModelEvaluationMetrics?> GetModelMetricsAsync(CancellationToken cancellationToken)
        => (await ProbeModelMetricsAsync(cancellationToken)).Metrics;

    public async Task<ModelMetricsProbe> ProbeModelMetricsAsync(CancellationToken cancellationToken)
    {
        try
        {
            var resp = await _http.GetAsync("http://127.0.0.1:8077/model-metrics", cancellationToken);
            if (resp.StatusCode == System.Net.HttpStatusCode.NotFound)
            {
                string? reason = null;
                try
                {
                    var body = await resp.Content.ReadFromJsonAsync<Dictionary<string, string>>(
                        cancellationToken: cancellationToken);
                    if (body is not null)
                        reason = body.GetValueOrDefault("reason") ?? body.GetValueOrDefault("detail");
                }
                catch { }
                return new(true, "not-available", reason ?? "scorer-returned-404", null);
            }
            resp.EnsureSuccessStatusCode();
            var metrics = await resp.Content.ReadFromJsonAsync<ModelEvaluationMetrics>(
                cancellationToken: cancellationToken);
            return metrics is null
                ? new(true, "not-available", "empty-response", null)
                : new(true, "available", null, metrics);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException)
        {
            _logger.LogDebug("Model evaluation unavailable: {Message}", e.Message);
            return new(false, "unreachable", e.Message, null);
        }
    }
}
