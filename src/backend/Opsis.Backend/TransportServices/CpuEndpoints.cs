using Microsoft.EntityFrameworkCore;
using Opsis.Backend.Storage;

namespace Opsis.Backend.TransportServices;

public static class CpuEndpoints
{
    public static void MapCpuEndpoints(this WebApplication app)
    {
        app.MapGet("/api/cpu/stats", async (IDbContextFactory<OpsisDbContext> factory) =>
        {
            await using var db = await factory.CreateDbContextAsync();

            var hourAgo     = DateTime.UtcNow.AddHours(-1);
            var todayStart  = DateTime.Today.ToUniversalTime();
            var lastHour    = db.CpuReadings.Where(r => r.Timestamp >= hourAgo);

            double? avg1hr = await lastHour.AnyAsync()
                ? (double?)await lastHour.AverageAsync(r => (double)r.Usage)
                : null;

            var peakRow = await db.CpuReadings
                .Where(r => r.Timestamp >= todayStart)
                .OrderByDescending(r => r.Usage)
                .FirstOrDefaultAsync();

            // SQLite strips DateTime.Kind — re-stamp as Utc so the browser converts correctly.
            var peakTs = peakRow != null
                ? DateTime.SpecifyKind(peakRow.Timestamp, DateTimeKind.Utc)
                : (DateTime?)null;

            return Results.Json(new { avg1hr, peakToday = peakRow?.Usage, peakTimestamp = peakTs });
        });

        app.MapGet("/api/history/cpu", async (IDbContextFactory<OpsisDbContext> factory, int? limit) =>
        {
            await using var db = await factory.CreateDbContextAsync();
            var query = db.CpuReadings.OrderByDescending(r => r.Timestamp);
            return limit.HasValue ? await query.Take(limit.Value).ToListAsync() : await query.ToListAsync();
        });
    }
}
