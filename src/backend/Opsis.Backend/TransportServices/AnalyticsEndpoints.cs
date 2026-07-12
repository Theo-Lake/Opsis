using System.Data;
using System.Data.Common;
using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Opsis.Backend.Storage;

namespace Opsis.Backend.TransportServices;

// Analytics: the with/without-Argus comparison, powered by the ArgusEnabled label on telemetry.
// Uses the small system tables (Cpu/Ram = 1 row/tick), so it stays fast without caching.
public static class AnalyticsEndpoints
{
    // metric key -> (table, column) for the with/without queries.
    private static readonly Dictionary<string, (string table, string col)> Metrics =
        new(StringComparer.OrdinalIgnoreCase)
        {
            ["cpu"] = ("CpuReadings", "Usage"),
            ["ram"] = ("RamReadings", "UsagePercentage"),
        };

    public static void MapAnalyticsEndpoints(this WebApplication app)
    {
        // Avg/peak per metric, split by whether Argus was on. `on`/`off` are null when that group
        // has no rows yet (e.g. no baseline collected) -> the frontend tile shows its no-data state.

        app.MapGet("/api/analytics/comparison", async (IDbContextFactory<OpsisDbContext> factory) =>
        {
            await using var db = await factory.CreateDbContextAsync();

            var cpu = await db.CpuReadings.GroupBy(x => x.ArgusEnabled)
                .Select(g => new
                {
                    on = g.Key,
                    avgUsage = g.Average(x => (double)x.Usage),
                    avgTemp = g.Average(x => (double)x.Temperature),
                    count = g.Count(),
                })
                .ToListAsync();

            var ram = await db.RamReadings.GroupBy(x => x.ArgusEnabled)
                .Select(g => new
                {
                    on = g.Key,
                    avgUsage = g.Average(x => (double)x.UsagePercentage),
                    peak = g.Max(x => (double)x.UsagePercentage),
                })
                .ToListAsync();

            var cpuOn = cpu.FirstOrDefault(x => x.on);
            var cpuOff = cpu.FirstOrDefault(x => !x.on);
            var ramOn = ram.FirstOrDefault(x => x.on);
            var ramOff = ram.FirstOrDefault(x => !x.on);

            var metrics = new[]
            {
                new { key = "avgCpu", label = "Avg CPU", unit = "%", betterLower = true, on = cpuOn?.avgUsage, off = cpuOff?.avgUsage },
                new { key = "avgRam", label = "Avg RAM", unit = "%", betterLower = true, on = ramOn?.avgUsage, off = ramOff?.avgUsage },
                new { key = "peakRam", label = "Peak RAM", unit = "%", betterLower = true, on = ramOn?.peak, off = ramOff?.peak },
                new { key = "avgTemp", label = "Avg Temp", unit = "°C", betterLower = true, on = cpuOn?.avgTemp, off = cpuOff?.avgTemp },
            };

            // Total rows per Argus state across all four tables (+ a proportional byte estimate).
            var rowsOn = (cpuOn?.count ?? 0)
                + await db.RamReadings.CountAsync(x => x.ArgusEnabled)
                + await db.GpuReadings.CountAsync(x => x.ArgusEnabled)
                + await db.ProcessReadings.CountAsync(x => x.ArgusEnabled);
            var rowsOff = (cpuOff?.count ?? 0)
                + await db.RamReadings.CountAsync(x => !x.ArgusEnabled)
                + await db.GpuReadings.CountAsync(x => !x.ArgusEnabled)
                + await db.ProcessReadings.CountAsync(x => !x.ArgusEnabled);

            var dbBytes = await DbSizeBytesAsync(await OpenAsync(db));
            long totalRows = rowsOn + rowsOff;
            long bytesOn = totalRows > 0 ? (long)(dbBytes * ((double)rowsOn / totalRows)) : 0;
            long bytesOff = totalRows > 0 ? (long)(dbBytes * ((double)rowsOff / totalRows)) : 0;

            return Results.Json(new
            {
                metrics,
                samplesOn = cpuOn?.count ?? 0,
                samplesOff = cpuOff?.count ?? 0,
                dataOn = new { rows = rowsOn, bytes = bytesOn },
                dataOff = new { rows = rowsOff, bytes = bytesOff },
            });
        });

        // Per-day avg WITH Argus vs a flat WITHOUT-Argus baseline line (feeds the ComparisonChart).
        app.MapGet("/api/analytics/series", async (IDbContextFactory<OpsisDbContext> factory, string metric) =>
        {
            if (!Metrics.TryGetValue(metric ?? "", out var m))
                return Results.NotFound(new { error = "unknown metric" });

            await using var db = await factory.CreateDbContextAsync();
            var conn = await OpenAsync(db);

            var perDay = new List<(string day, double avg)>();
            using (var cmd = conn.CreateCommand())
            {
                cmd.CommandText = $"SELECT date(Timestamp) d, AVG({m.col}) a FROM {m.table} WHERE ArgusEnabled = 1 GROUP BY d ORDER BY d";
                using var r = await cmd.ExecuteReaderAsync();
                while (await r.ReadAsync())
                    if (!r.IsDBNull(0)) perDay.Add((r.GetString(0), Convert.ToDouble(r.GetValue(1))));
            }
            var last = perDay.TakeLast(14).ToList();

            var baseline = await ScalarAsync(conn, $"SELECT AVG({m.col}) FROM {m.table} WHERE ArgusEnabled = 0");

            var labels = last.Select(p => FormatDay(p.day)).ToList();
            var withData = last.Select(p => Math.Round(p.avg, 1)).ToList();
            var withoutData = baseline is double b
                ? Enumerable.Repeat(Math.Round(b, 1), last.Count).ToList()
                : new List<double>();

            return Results.Json(new
            {
                labels,
                withData,
                withoutData,
                withAvg = withData.Count > 0 ? Math.Round(withData.Average(), 1) : (double?)null,
                withoutAvg = baseline is double bb ? Math.Round(bb, 1) : (double?)null,
            });
        });

        // Usage histogram (10 buckets of 10%), one series per Argus state (feeds the DistributionChart).
        app.MapGet("/api/analytics/distribution", async (IDbContextFactory<OpsisDbContext> factory, string metric) =>
        {
            if (!Metrics.TryGetValue(metric ?? "", out var m))
                return Results.NotFound(new { error = "unknown metric" });

            await using var db = await factory.CreateDbContextAsync();
            var conn = await OpenAsync(db);

            var withBins = await BucketsAsync(conn, m.table, m.col, argus: true);
            var withoutBins = await BucketsAsync(conn, m.table, m.col, argus: false);
            var binLabels = Enumerable.Range(0, 10).Select(i => $"{i * 10}-{i * 10 + 10}").ToArray();

            return Results.Json(new { binLabels, withBins, withoutBins });
        });

        // How "ready" Argus is. Driven by days of telemetry (the shipped model adapts to this
        // machine via auto-retrains, ~every 4 days), plus the Argus-off baseline hours for the
        // with/without proof. TODO: also weight the actual number of retrain cycles completed.
        app.MapGet("/api/analytics/maturity", async (IDbContextFactory<OpsisDbContext> factory) =>
        {
            await using var db = await factory.CreateDbContextAsync();

            var baselineRows = await db.CpuReadings.CountAsync(x => !x.ArgusEnabled);
            var baselineHours = Math.Round(baselineRows / 3600.0, 1);   // ~1 row/sec

            var min = await db.CpuReadings.MinAsync(x => (DateTime?)x.Timestamp);
            var max = await db.CpuReadings.MaxAsync(x => (DateTime?)x.Timestamp);
            var daysOfData = min is null || max is null
                ? 0
                : (int)(max.Value - min.Value).TotalDays + 1;

            // ~14 days of telemetry ≈ a mature model (retrains have adapted the baselines by then).
            var percentReady = (int)Math.Min(100, Math.Round(daysOfData / 14.0 * 100));
            var confidence = percentReady >= 80 ? "good" : percentReady >= 40 ? "building" : "cold start";

            return Results.Json(new { percentReady, daysOfData, baselineHours, confidence });
        });
    }

    private static async Task<DbConnection> OpenAsync(OpsisDbContext db)
    {
        var conn = db.Database.GetDbConnection();
        if (conn.State != ConnectionState.Open) await conn.OpenAsync();
        return conn;
    }

    private static async Task<long> DbSizeBytesAsync(DbConnection conn)
    {
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "PRAGMA page_count;";
        var pageCount = Convert.ToInt64(await cmd.ExecuteScalarAsync());
        cmd.CommandText = "PRAGMA page_size;";
        var pageSize = Convert.ToInt64(await cmd.ExecuteScalarAsync());
        return pageCount * pageSize;
    }

    private static async Task<double?> ScalarAsync(DbConnection conn, string sql)
    {
        using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        var v = await cmd.ExecuteScalarAsync();
        return v is null || v == DBNull.Value ? null : Convert.ToDouble(v);
    }

    private static async Task<int[]> BucketsAsync(DbConnection conn, string table, string col, bool argus)
    {
        var bins = new int[10];
        using var cmd = conn.CreateCommand();
        cmd.CommandText = $"SELECT CAST({col} / 10 AS INT) b, COUNT(*) c FROM {table} WHERE ArgusEnabled = {(argus ? 1 : 0)} GROUP BY b";
        using var r = await cmd.ExecuteReaderAsync();
        while (await r.ReadAsync())
        {
            if (r.IsDBNull(0)) continue;
            var idx = Math.Clamp(Convert.ToInt32(r.GetValue(0)), 0, 9);
            bins[idx] += Convert.ToInt32(r.GetValue(1));
        }
        return bins;
    }

    private static string FormatDay(string iso) =>
        DateTime.TryParse(iso, CultureInfo.InvariantCulture, DateTimeStyles.None, out var dt)
            ? dt.ToString("MMM d", CultureInfo.InvariantCulture)
            : iso;
}
