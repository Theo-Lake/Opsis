using Microsoft.EntityFrameworkCore;
using Opsis.Backend.Storage;

namespace Opsis.Backend.TransportServices;

public static class GpuEndpoints
{
    public static void MapGpuEndpoints(this WebApplication app)
    {
        app.MapGet("/api/gpu/stats", async (IDbContextFactory<OpsisDbContext> factory) =>
        {
            await using var db = await factory.CreateDbContextAsync();

            var hourAgo    = DateTime.UtcNow.AddHours(-1);
            var todayStart = DateTime.SpecifyKind(DateTime.Today.ToUniversalTime(), DateTimeKind.Utc);
            var lastHour   = db.GpuReadings.Where(r => r.Timestamp >= hourAgo);

            double? avg1hr = await lastHour.AnyAsync()
                ? (double?)await lastHour.AverageAsync(r => (double)r.Usage)
                : null;

            var peakRow = await db.GpuReadings
                .Where(r => r.Timestamp >= todayStart)
                .OrderByDescending(r => r.Usage)
                .FirstOrDefaultAsync();

            var peakTs = peakRow != null
                ? DateTime.SpecifyKind(peakRow.Timestamp, DateTimeKind.Utc)
                : (DateTime?)null;

            return Results.Json(new { avg1hr, peakToday = peakRow?.Usage, peakTimestamp = peakTs });
        });

        app.MapGet("/api/history/gpu", async (IDbContextFactory<OpsisDbContext> factory, int? limit) =>
        {
            await using var db = await factory.CreateDbContextAsync();
            var query = db.GpuReadings.OrderByDescending(r => r.Timestamp);
            return limit.HasValue ? await query.Take(limit.Value).ToListAsync() : await query.ToListAsync();
        });
    }
}
