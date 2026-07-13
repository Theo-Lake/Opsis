using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Opsis.Backend.Storage;

namespace Opsis.Backend.TransportServices;

public static class RiskEndpoints
{
    public static void MapRiskEndpoints(this WebApplication app)
    {
        app.MapGet("/api/risk/trend", async (
            IDbContextFactory<OpsisDbContext> factory,
            int days = 7) =>
        {
            days = days is <= 0 or > 90 ? 7 : days;
            await using var db = await factory.CreateDbContextAsync();
            var since = DateTime.UtcNow.Date.AddDays(-days + 1);
            var peaks = await ReadDailyPeaksAsync(db, since);

            var data = new List<double>(days);
            var labels = new List<string>(days);
            for (var offset = 0; offset < days; offset++)
            {
                var day = since.AddDays(offset);
                data.Add(Math.Round(peaks.GetValueOrDefault(day)));
                // InvariantCulture so day names are English regardless of the server's locale.
                labels.Add(day.ToString("ddd", CultureInfo.InvariantCulture));
            }

            string? delta = data.Count >= 2 && data[0] > 0
                ? $"{Math.Round((data[^1] - data[0]) / data[0] * 100):+0;-0;0}% this week"
                : null;

            return Results.Json(new { data, labels, deltaLabel = delta });
        });

        app.MapGet("/api/risk/heatmap", async (IDbContextFactory<OpsisDbContext> factory) =>
        {
            await using var db = await factory.CreateDbContextAsync();
            var since = DateTime.UtcNow.Date.AddDays(-27);
            var peaks = await ReadDailyPeaksAsync(db, since);

            static int Bucket(double peak) => peak <= 0 ? 0 : peak < 40 ? 1 : peak < 70 ? 2 : peak < 85 ? 3 : 4;
            var data = Enumerable.Range(0, 28)
                .Select(offset => Bucket(peaks.GetValueOrDefault(since.AddDays(offset))))
                .ToArray();

            return Results.Json(new { data });
        });

        app.MapGet("/api/risk/summary", async (
            IDbContextFactory<OpsisDbContext> factory,
            MonitoringState state) =>
        {
            await using var db = await factory.CreateDbContextAsync();

            // "Today" only: today's rows are always raw (the optimizer only rolls up rows >14 days
            // old), so this scans ~a day of data and needs no summaries union.
            var todayStart = DateTime.UtcNow.Date;
            var risksFound = await db.ProcessReadings
                .Where(process => process.Timestamp >= todayStart && process.RiskScore >= 70)
                .Select(process => process.Name)
                .Distinct()
                .CountAsync();

            return Results.Json(new
            {
                risksFound,
                threatsNeutralized = state.ThreatsNeutralizedToday,
            });
        });
    }

    private static async Task<Dictionary<DateTime, double>> ReadDailyPeaksAsync(
        OpsisDbContext db,
        DateTime since)
    {
        var raw = await db.ProcessReadings
            .Where(process => process.Timestamp >= since)
            .GroupBy(process => process.Timestamp.Date)
            .Select(group => new { Day = group.Key, Peak = (double)group.Max(process => process.RiskScore) })
            .ToListAsync();

        var sinceDay = since.ToString("yyyy-MM-dd");
        // Day is sortable ISO yyyy-MM-dd text. Explicit SQL avoids relying on provider-specific
        // translation of an ordinal string comparison.
        var summarizedRows = await db.ProcessDailySummaries
            .FromSqlInterpolated($"SELECT * FROM ProcessDailySummaries WHERE Day >= {sinceDay}")
            .AsNoTracking()
            .ToListAsync();
        var summarized = summarizedRows
            .GroupBy(summary => summary.Day)
            .Select(group => new { Day = group.Key, Peak = group.Max(summary => summary.RiskMax) });

        var peaks = raw.ToDictionary(point => point.Day, point => point.Peak);
        foreach (var point in summarized)
        {
            // DateTimeStyles.None: parse the UTC calendar day as-is (no local-time conversion), so the
            // key matches the raw peaks + the loop lookups. AssumeUniversal would shift it a day west of UTC.
            if (!DateTime.TryParseExact(point.Day, "yyyy-MM-dd", CultureInfo.InvariantCulture,
                    DateTimeStyles.None, out var day)) continue;
            day = day.Date;
            peaks[day] = Math.Max(peaks.GetValueOrDefault(day), point.Peak);
        }
        return peaks;
    }
}
