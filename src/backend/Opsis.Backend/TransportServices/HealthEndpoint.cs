namespace Opsis.Backend.TransportServices;

public static class HealthEndpoint
{
    public static void MapHealthEndpoints(this WebApplication app)
    {
        app.MapGet("/api/health", async (MlEndpoint ml, CancellationToken cancellationToken) =>
        {
            var probe = await ml.ProbeModelMetricsAsync(cancellationToken);
            return Results.Ok(new { backend = true, scorer = probe.ScorerReachable });
        });
    }
}
