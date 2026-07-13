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

        app.MapGet("/api/analytics/efficiency", async (IDbContextFactory<OpsisDbContext> factory) =>
        {
            await using var db = await factory.CreateDbContextAsync();
            var since = DateTime.UtcNow.AddHours(-24);

            var cpu = await db.CpuReadings.Where(x => x.Timestamp >= since)
                .GroupBy(_ => 1).Select(g => new
                {
                    Count = g.Count(), Usage = g.Average(x => (double)x.Usage),
                    Temperature = g.Where(x => x.Temperature > 0).Average(x => (double?)x.Temperature),
                    Throttled = g.Count(x => x.IsThrottling),
                }).FirstOrDefaultAsync();
            var ram = await db.RamReadings.Where(x => x.Timestamp >= since)
                .GroupBy(_ => 1).Select(g => new
                {
                    Count = g.Count(), Usage = g.Average(x => (double)x.UsagePercentage),
                    PageFileActive = g.Count(x => x.IsPageFileActive),
                }).FirstOrDefaultAsync();

            var cpuScore = cpu is null ? (int?)null : ScoreCpu(cpu.Usage, cpu.Throttled / (double)cpu.Count);
            var ramScore = ram is null ? (int?)null : ScoreRam(ram.Usage, ram.PageFileActive / (double)ram.Count);
            var thermalScore = cpu?.Temperature is double temperature ? ScoreThermal(temperature) : (int?)null;
            var score = Composite(cpuScore, ramScore, thermalScore);
            var history = await ReadEfficiencyHistoryAsync(db, 14);
            var deltaValue = history.Count >= 8 ? history[^1].score - history[^8].score : (int?)null;

            return Results.Json(new
            {
                score, deltaPoints = deltaValue,
                history = history.Select(x => x.score),
                subScores = new object[]
                {
                    new { label = "CPU", value = cpuScore }, new { label = "RAM", value = ramScore },
                    new { label = "Thermal", value = thermalScore },
                    new { label = "I/O", value = (int?)null }, new { label = "Responsiveness", value = (int?)null },
                },
            });
        });

        app.MapGet("/api/analytics/impact", async (IDbContextFactory<OpsisDbContext> factory, string? range) =>
        {
            await using var db = await factory.CreateDbContextAsync();
            var startDay = RangeStart(range);
            var query = db.ArgusActionDaily.AsNoTracking();
            if (startDay is not null) query = query.Where(x => string.Compare(x.Day, startDay) >= 0);

            var rows = await query.ToListAsync();
            var dailyRam = rows.GroupBy(x => x.Day).OrderBy(g => g.Key)
                .Select(g => new { label = FormatDay(g.Key), value = Math.Round(g.Sum(x => x.RamFreedMb), 1) })
                .ToList();
            double cumulative = 0;
            var ramHistory = dailyRam.Select(x => new { x.label, value = Math.Round(cumulative += x.value, 1) }).ToList();
            var actions = rows.GroupBy(x => x.ActionType)
                .Select(g => new { type = g.Key, count = g.Sum(x => x.Count) }).OrderByDescending(x => x.count).ToList();
            var wins = rows.GroupBy(x => x.ProcessName)
                .Select(g => new { name = g.Key, actions = g.Sum(x => x.Count), ramFreedMb = Math.Round(g.Sum(x => x.RamFreedMb), 1) })
                .OrderByDescending(x => x.ramFreedMb).ThenByDescending(x => x.actions).Take(5).ToList();
            var cpuSeconds = rows.Sum(x => x.CpuSecondsSaved);
            var cpuHistory = rows.GroupBy(x => x.Day).OrderBy(g => g.Key)
                .Select(g => new
                {
                    label = FormatDay(g.Key),
                    value = Math.Round(g.Sum(x => x.CpuSecondsSaved) / 3600, 3),
                }).ToList();

            return Results.Json(new
            {
                totalActions = rows.Sum(x => x.Count),
                appsOptimized = rows.Where(x => x.Count > 0).Select(x => x.ProcessName).Distinct(StringComparer.OrdinalIgnoreCase).Count(),
                totalRamFreedMb = Math.Round(rows.Sum(x => x.RamFreedMb), 1),
                cpuSecondsSaved = Math.Round(cpuSeconds, 1),
                cpuHoursSaved = cpuSeconds > 0 ? Math.Round(cpuSeconds / 3600, 1) : (double?)null,
                ramHistory,
                cpuHistory,
                actions,
                wins,
            });
        });
    }

    private static int Clamp(double value) => (int)Math.Round(Math.Clamp(value, 0, 100));
    private static int ScoreCpu(double usage, double throttledRatio) => Clamp(100 - usage - 20 * throttledRatio);
    private static int ScoreRam(double usage, double pageFileRatio) => Clamp(100 - usage - 10 * pageFileRatio);
    private static int ScoreThermal(double temperature) => Clamp((90 - temperature) / 45 * 100);
    private static int? Composite(params int?[] scores)
    {
        var present = scores.Where(x => x.HasValue).Select(x => x!.Value).ToArray();
        return present.Length == 0 ? null : (int)Math.Round(present.Average());
    }

    private static async Task<List<(string day, int score)>> ReadEfficiencyHistoryAsync(OpsisDbContext db, int days)
    {
        var since = DateTime.UtcNow.Date.AddDays(-days + 1);
        var cpu = await db.CpuReadings.Where(x => x.Timestamp >= since)
            .GroupBy(x => x.Timestamp.Date).Select(g => new
            {
                Day = g.Key, Count = g.Count(), Usage = g.Average(x => (double)x.Usage),
                Temperature = g.Where(x => x.Temperature > 0).Average(x => (double?)x.Temperature),
                Throttled = g.Count(x => x.IsThrottling),
            }).ToListAsync();
        var ram = await db.RamReadings.Where(x => x.Timestamp >= since)
            .GroupBy(x => x.Timestamp.Date).Select(g => new
            {
                Day = g.Key, Count = g.Count(), Usage = g.Average(x => (double)x.UsagePercentage),
                PageFileActive = g.Count(x => x.IsPageFileActive),
            }).ToListAsync();

        var result = new List<(string day, int score)>();
        for (var i = 0; i < days; i++)
        {
            var day = since.AddDays(i);
            var c = cpu.FirstOrDefault(x => x.Day == day);
            var r = ram.FirstOrDefault(x => x.Day == day);
            var score = Composite(
                c is null ? null : ScoreCpu(c.Usage, c.Throttled / (double)c.Count),
                r is null ? null : ScoreRam(r.Usage, r.PageFileActive / (double)r.Count),
                c?.Temperature is double temperature ? ScoreThermal(temperature) : null);
            if (score is int value) result.Add((day.ToString("yyyy-MM-dd"), value));
        }
        return result;
    }

    private static string? RangeStart(string? range) => range?.ToLowerInvariant() switch
    {
        "1w" => DateTime.UtcNow.Date.AddDays(-6).ToString("yyyy-MM-dd"),
        "1m" => DateTime.UtcNow.Date.AddDays(-29).ToString("yyyy-MM-dd"),
        _ => null,
    };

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
