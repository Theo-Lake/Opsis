using System.Data;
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
            int days = 7,
            int tzOffsetMinutes = 0) =>
        {
            days = days is <= 0 or > 90 ? 7 : days;
            await using var db = await factory.CreateDbContextAsync();
            var sinceLocalDay = LocalToday(tzOffsetMinutes).AddDays(-days + 1);
            var since = LocalDayStartUtc(sinceLocalDay, tzOffsetMinutes);
            var peaks = await ReadDailyPeaksAsync(db, since, tzOffsetMinutes);

            var data = new List<double>(days);
            var labels = new List<string>(days);
            for (var offset = 0; offset < days; offset++)
            {
                var day = sinceLocalDay.AddDays(offset);
                data.Add(Math.Round(peaks.GetValueOrDefault(day)));
                // InvariantCulture so day names are English regardless of the server's locale.
                labels.Add(day.ToString("ddd", CultureInfo.InvariantCulture));
            }

            string? delta = data.Count >= 2 && data[0] > 0
                ? $"{Math.Round((data[^1] - data[0]) / data[0] * 100):+0;-0;0}% this week"
                : null;

            return Results.Json(new { data, labels, deltaLabel = delta });
        });

        app.MapGet("/api/risk/heatmap", async (
            IDbContextFactory<OpsisDbContext> factory,
            int tzOffsetMinutes = 0) =>
        {
            await using var db = await factory.CreateDbContextAsync();
            var sinceLocalDay = LocalToday(tzOffsetMinutes).AddDays(-27);
            var since = LocalDayStartUtc(sinceLocalDay, tzOffsetMinutes);
            var peaks = await ReadDailyPeaksAsync(db, since, tzOffsetMinutes);

            static int Bucket(double peak) => peak <= 0 ? 0 : peak < 40 ? 1 : peak < 70 ? 2 : peak < 85 ? 3 : 4;
            var data = Enumerable.Range(0, 28)
                .Select(offset => Bucket(peaks.GetValueOrDefault(sinceLocalDay.AddDays(offset))))
                .ToArray();

            return Results.Json(new { data });
        });

        app.MapGet("/api/risk/summary", async (
            IDbContextFactory<OpsisDbContext> factory,
            MonitoringState state,
            int tzOffsetMinutes = 0) =>
        {
            await using var db = await factory.CreateDbContextAsync();

            // "Today" in the user's local calendar day, not UTC's - UTC midnight can land hours
            // into a US user's evening and silently zero this out mid-day. Today's rows are always
            // raw (the optimizer only rolls up rows >14 days old), so this needs no summaries union.
            var todayStart = LocalDayStartUtc(LocalToday(tzOffsetMinutes), tzOffsetMinutes);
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

    // offsetMinutes follows JS Date.getTimezoneOffset() convention (UTC minus local, in minutes).
    // Keeping day boundaries on the user's local clock instead of UTC's matters because UTC
    // midnight can land hours into a US user's afternoon/evening, silently rolling "today" over
    // early and dropping same-local-day risk activity from the count.
    private static DateTime LocalToday(int offsetMinutes) =>
        DateTime.UtcNow.AddMinutes(-offsetMinutes).Date;

    private static DateTime LocalDayStartUtc(DateTime localDay, int offsetMinutes) =>
        localDay.AddMinutes(offsetMinutes);

    private static async Task<Dictionary<DateTime, double>> ReadDailyPeaksAsync(
        OpsisDbContext db,
        DateTime since,
        int offsetMinutes)
    {
        // Raw rows: aggregate MAX(RiskScore) per LOCAL calendar day directly in SQLite, using
        // date()'s shift modifier to convert each UTC timestamp to local before truncating to a
        // day. ProcessReadings runs into the millions of rows, so pulling every matching row into
        // memory to group client-side (the first cut of this fix) measured multiple seconds per
        // request - this keeps the aggregation, and the row volume, inside the database.
        var conn = db.Database.GetDbConnection();
        if (conn.State != ConnectionState.Open) await conn.OpenAsync();

        var peaks = new Dictionary<DateTime, double>();
        using (var cmd = conn.CreateCommand())
        {
            cmd.CommandText = """
                SELECT date(Timestamp, $shift) AS Day, MAX(RiskScore) AS Peak
                FROM ProcessReadings
                WHERE Timestamp >= $since
                GROUP BY Day;
                """;
            var shift = cmd.CreateParameter();
            shift.ParameterName = "$shift";
            // SQLite date() modifier syntax ("N minutes" adds, "-N minutes" subtracts) - shifts
            // the UTC timestamp to local time before date() truncates it to a calendar day.
            shift.Value = $"{-offsetMinutes} minutes";
            cmd.Parameters.Add(shift);
            var sinceParameter = cmd.CreateParameter();
            sinceParameter.ParameterName = "$since";
            sinceParameter.Value = since;
            cmd.Parameters.Add(sinceParameter);

            using var reader = await cmd.ExecuteReaderAsync();
            while (await reader.ReadAsync())
            {
                if (reader.IsDBNull(0) || reader.IsDBNull(1)) continue;
                if (DateTime.TryParseExact(reader.GetString(0), "yyyy-MM-dd", CultureInfo.InvariantCulture,
                        DateTimeStyles.None, out var day))
                    peaks[day.Date] = Convert.ToDouble(reader.GetValue(1));
            }
        }

        var sinceDay = since.ToString("yyyy-MM-dd");
        // Day is sortable ISO yyyy-MM-dd text. Explicit SQL avoids relying on provider-specific
        // translation of an ordinal string comparison.
        var summarizedRows = await db.ProcessDailySummaries
            .FromSqlInterpolated($"SELECT * FROM ProcessDailySummaries WHERE Day >= {sinceDay}")
            .AsNoTracking()
            .ToListAsync();

        // Summarized rows were bucketed to a UTC calendar day back when they were rolled up, and
        // the source rows are gone by then - they can't be reclassified into local days
        // retroactively. This only affects data older than the retention window; today and recent
        // days always come from the raw, correctly-local-bucketed peaks above.
        foreach (var summary in summarizedRows)
        {
            // DateTimeStyles.None: parse the UTC calendar day as-is (no local-time conversion).
            if (!DateTime.TryParseExact(summary.Day, "yyyy-MM-dd", CultureInfo.InvariantCulture,
                    DateTimeStyles.None, out var day)) continue;
            day = day.Date;
            peaks[day] = Math.Max(peaks.GetValueOrDefault(day), summary.RiskMax);
        }
        return peaks;
    }
}
