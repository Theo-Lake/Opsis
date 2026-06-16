using Microsoft.EntityFrameworkCore;
using Opsis.Backend.Storage;

namespace Opsis.Backend.TransportServices;

public static class RamEndpoints
{
    public static void MapRamEndpoints(this WebApplication app)
    {
        app.MapGet("/api/ram/stats", async (IDbContextFactory<OpsisDbContext> factory) =>
        {
            await using var db = await factory.CreateDbContextAsync();

            var hourAgo    = DateTime.UtcNow.AddHours(-1);
            var todayStart = DateTime.SpecifyKind(DateTime.Today.ToUniversalTime(), DateTimeKind.Utc);
            var lastHour   = db.RamReadings.Where(r => r.Timestamp >= hourAgo);

            double? avg1hr = await lastHour.AnyAsync()
                ? (double?)await lastHour.AverageAsync(r => (double)r.UsagePercentage)
                : null;

            var peakRow = await db.RamReadings
                .Where(r => r.Timestamp >= todayStart)
                .OrderByDescending(r => r.UsagePercentage)
                .FirstOrDefaultAsync();

            var peakTs = peakRow != null
                ? DateTime.SpecifyKind(peakRow.Timestamp, DateTimeKind.Utc)
                : (DateTime?)null;

            return Results.Json(new { avg1hr, peakToday = peakRow?.UsagePercentage, peakTimestamp = peakTs });
        });

        app.MapGet("/api/history/ram", async (IDbContextFactory<OpsisDbContext> factory, int? limit) =>
        {
            await using var db = await factory.CreateDbContextAsync();
            var query = db.RamReadings.OrderByDescending(r => r.Timestamp);
            return limit.HasValue ? await query.Take(limit.Value).ToListAsync() : await query.ToListAsync();
        });
    }
}
