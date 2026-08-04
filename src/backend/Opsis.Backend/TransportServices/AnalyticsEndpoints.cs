using System.Data;
using System.Data.Common;
using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Opsis.Backend.Storage;
using Opsis.Backend.Collectors.CPU;

namespace Opsis.Backend.TransportServices;

// Analytics: the with/without-Argus comparison, powered by the ArgusEnabled label on telemetry.
// Uses the small system tables (Cpu/Ram = 1 row/tick), so it stays fast without caching.
public static class AnalyticsEndpoints
{
    // metric key -> raw table, raw usage column, and optimized daily-summary table.
    private static readonly Dictionary<string, (string table, string col, string summary)> Metrics =
        new(StringComparer.OrdinalIgnoreCase)
        {
            ["cpu"] = ("CpuReadings", "Usage", "CpuDailySummaries"),
            ["ram"] = ("RamReadings", "UsagePercentage", "RamDailySummaries"),
            ["gpu"] = ("GpuReadings", "Usage", "GpuDailySummaries"),
        };

    public static void MapAnalyticsEndpoints(this WebApplication app)
    {
        // Avg/peak per metric, split by whether Argus was on. `on`/`off` are null when that group
        // has no rows yet (e.g. no baseline collected) -> the frontend tile shows its no-data state.

        app.MapGet("/api/analytics/comparison", async (
            IDbContextFactory<OpsisDbContext> factory, int tzOffsetMinutes = 0) =>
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

            var gpu = await db.GpuReadings.GroupBy(x => x.ArgusEnabled)
                .Select(g => new
                {
                    on = g.Key,
                    avgUsage = g.Average(x => (double)x.Usage),
                    avgTemp = g.Average(x => (double)x.Temperature),
                    avgVram = g.Average(x => (double)x.VRamUsagePercent),
                })
                .ToListAsync();

            var cpuOn = cpu.FirstOrDefault(x => x.on);
            var cpuOff = cpu.FirstOrDefault(x => !x.on);
            var ramOn = ram.FirstOrDefault(x => x.on);
            var ramOff = ram.FirstOrDefault(x => !x.on);
            var gpuOn = gpu.FirstOrDefault(x => x.on);
            var gpuOff = gpu.FirstOrDefault(x => !x.on);

            var metrics = new[]
            {
                new { key = "avgCpu", label = "Avg CPU", unit = "%", betterLower = (bool?)true, on = cpuOn?.avgUsage, off = cpuOff?.avgUsage },
                new { key = "avgRam", label = "Avg RAM", unit = "%", betterLower = (bool?)true, on = ramOn?.avgUsage, off = ramOff?.avgUsage },
                // Utilization is contextual, so null tells the UI not to label either direction good.
                new { key = "avgGpu", label = "Avg GPU", unit = "%", betterLower = (bool?)null, on = gpuOn?.avgUsage, off = gpuOff?.avgUsage },
                new { key = "avgGpuTemp", label = "Avg GPU Temp", unit = "°C", betterLower = (bool?)true, on = gpuOn?.avgTemp, off = gpuOff?.avgTemp },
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
        app.MapGet("/api/analytics/series", async (
            IDbContextFactory<OpsisDbContext> factory, string metric, string? range,
            int tzOffsetMinutes = 0) =>
        {
            if (!Metrics.TryGetValue(metric ?? "", out var m))
                return Results.NotFound(new { error = "unknown metric" });

            await using var db = await factory.CreateDbContextAsync();
            var conn = await OpenAsync(db);
            var normalizedRange = range?.ToLowerInvariant() switch
            {
                "1d" => "1d",
                "all" => "all",
                _ => "1w",
            };
            var sinceLocalDay = LocalToday(tzOffsetMinutes).AddDays(-6);
            var since = normalizedRange switch
            {
                "1d" => DateTime.UtcNow.AddDays(-1),
                "all" => DateTime.MinValue,
                _ => LocalDayStartUtc(sinceLocalDay, tzOffsetMinutes),
            };

            async Task<Dictionary<string, double>> ReadSeriesAsync(bool argusEnabled)
            {
                var points = new Dictionary<string, double>();
                using var cmd = conn.CreateCommand();
                if (normalizedRange == "1d")
                {
                    cmd.CommandText = $"""
                        SELECT strftime('%Y-%m-%d %H:00', Timestamp, $shift) bucket, AVG({m.col}) average
                        FROM {m.table}
                        WHERE ArgusEnabled = $argus AND Timestamp >= $since
                        GROUP BY bucket ORDER BY bucket;
                        """;
                }
                else
                {
                    cmd.CommandText = $"""
                        SELECT bucket, SUM(total) / SUM(samples) average
                        FROM (
                            SELECT date(Timestamp, $shift) bucket, SUM({m.col}) total, COUNT(*) samples
                            FROM {m.table}
                            WHERE ArgusEnabled = $argus AND Timestamp >= $since
                            GROUP BY bucket
                            UNION ALL
                            SELECT Day bucket, UsageSum total, SampleCount samples
                            FROM {m.summary}
                            WHERE ArgusEnabled = $argus AND Day >= $sinceDay
                        )
                        GROUP BY bucket ORDER BY bucket;
                        """;
                    var sinceDay = cmd.CreateParameter();
                    sinceDay.ParameterName = "$sinceDay";
                    sinceDay.Value = normalizedRange == "all"
                        ? DateTime.MinValue.ToString("yyyy-MM-dd")
                        : sinceLocalDay.ToString("yyyy-MM-dd");
                    cmd.Parameters.Add(sinceDay);
                }
                var shift = cmd.CreateParameter();
                shift.ParameterName = "$shift";
                shift.Value = $"{-tzOffsetMinutes} minutes";
                cmd.Parameters.Add(shift);
                var sinceParameter = cmd.CreateParameter();
                sinceParameter.ParameterName = "$since";
                sinceParameter.Value = since;
                cmd.Parameters.Add(sinceParameter);
                var argusParameter = cmd.CreateParameter();
                argusParameter.ParameterName = "$argus";
                argusParameter.Value = argusEnabled ? 1 : 0;
                cmd.Parameters.Add(argusParameter);
                using var r = await cmd.ExecuteReaderAsync();
                while (await r.ReadAsync())
                    if (!r.IsDBNull(0) && !r.IsDBNull(1))
                        points[r.GetString(0)] = Convert.ToDouble(r.GetValue(1));
                return points;
            }

            var withSeries = await ReadSeriesAsync(true);
            var withoutSeries = await ReadSeriesAsync(false);
            var buckets = withSeries.Keys.Concat(withoutSeries.Keys)
                .Distinct(StringComparer.Ordinal)
                .OrderBy(bucket => bucket)
                .ToList();

            var labels = buckets.Select(bucket => normalizedRange == "1d"
                ? DateTime.Parse(bucket, CultureInfo.InvariantCulture).ToString("HH:mm")
                : FormatDay(bucket)).ToList();
            var withData = buckets.Select(bucket => withSeries.TryGetValue(bucket, out var value)
                ? (double?)Math.Round(value, 1) : null).ToList();
            var withoutData = buckets.Select(bucket => withoutSeries.TryGetValue(bucket, out var value)
                ? (double?)Math.Round(value, 1) : null).ToList();
            var withValues = withData.OfType<double>().ToList();
            var withoutValues = withoutData.OfType<double>().ToList();

            return Results.Json(new
            {
                labels,
                withData,
                withoutData,
                withAvg = withValues.Count > 0 ? Math.Round(withValues.Average(), 1) : (double?)null,
                withoutAvg = withoutValues.Count > 0 ? Math.Round(withoutValues.Average(), 1) : (double?)null,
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
        app.MapGet("/api/analytics/maturity", async (
            IDbContextFactory<OpsisDbContext> factory, int tzOffsetMinutes = 0) =>
        {
            await using var db = await factory.CreateDbContextAsync();

            var baselineRows = await db.CpuReadings.CountAsync(x => !x.ArgusEnabled);
            var baselineHours = Math.Round(baselineRows / 3600.0, 1);   // ~1 row/sec

            var daysOfData = await CountDistinctLocalDaysAsync(db, tzOffsetMinutes);

            // ~14 days of telemetry ≈ a mature model (retrains have adapted the baselines by then).
            var percentReady = (int)Math.Min(100, Math.Round(daysOfData / 14.0 * 100));
            var confidence = percentReady >= 80 ? "good" : percentReady >= 40 ? "building" : "cold start";
            // Days counted are calendar days with any telemetry, so this is "days of use left".
            var daysRemaining = Math.Max(0, 14 - daysOfData);

            return Results.Json(new { percentReady, daysOfData, baselineHours, confidence, daysRemaining });
        });

        app.MapGet("/api/analytics/efficiency", async (
            IDbContextFactory<OpsisDbContext> factory, ICpuCollector cpuCollector,
            int tzOffsetMinutes = 0) =>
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
            var thermalSensorValid = cpuCollector.GetTemperatureSource() == "libre-hardware-monitor";
            var thermalScore = thermalSensorValid && cpu?.Temperature is double temperature
                ? ScoreThermal(temperature) : (int?)null;
            var score = Composite(cpuScore, ramScore, thermalScore);
            var history = await ReadEfficiencyHistoryAsync(db, 14, thermalSensorValid, tzOffsetMinutes);
            // Compare the live score with representative days from the previous calendar week.
            // Date filtering stays correct when telemetry has gaps; list offsets do not.
            var localToday = LocalToday(tzOffsetMinutes);
            var weekAgoStart = localToday.AddDays(-13);
            var weekAgoEnd = localToday.AddDays(-7);
            var baselineDays = history
                .Where(x => x.day >= weekAgoStart && x.day <= weekAgoEnd)
                .Select(x => x.score)
                .ToList();
            var deltaValue = score is int current && baselineDays.Count >= 3
                ? current - (int)Math.Round(baselineDays.Average())
                : (int?)null;

            return Results.Json(new
            {
                score, deltaPoints = deltaValue, thermalSensorValid,
                history = history.Select(x => x.score),
                subScores = new object[]
                {
                    new { label = "CPU", value = cpuScore }, new { label = "RAM", value = ramScore },
                    new { label = "Thermal", value = thermalScore },
                    new { label = "I/O", value = (int?)null }, new { label = "Responsiveness", value = (int?)null },
                },
            });
        });

        app.MapGet("/api/analytics/impact", async (
            IDbContextFactory<OpsisDbContext> factory, string? range,
            int tzOffsetMinutes = 0) =>
        {
            await using var db = await factory.CreateDbContextAsync();
            var startDay = RangeStart(range, tzOffsetMinutes);
            var rows = await db.ArgusActionDaily.AsNoTracking().ToListAsync();
            // ArgusActionDaily is already compacted by UTC day and has no source timestamp left.
            // Shift its UTC-midnight day marker onto the user's calendar before grouping/labeling.
            var localRows = rows.Select(x => new
            {
                Row = x,
                Day = ParseDay(x.Day).AddMinutes(-tzOffsetMinutes).Date.ToString("yyyy-MM-dd"),
            }).Where(x => startDay is null || string.CompareOrdinal(x.Day, startDay) >= 0).ToList();
            rows = localRows.Select(x => x.Row).ToList();
            var localTodayText = LocalToday(tzOffsetMinutes).ToString("yyyy-MM-dd");
            var historyRows = localRows.Where(x => x.Day != localTodayText).ToList();
            var dailyRam = historyRows.GroupBy(x => x.Day).OrderBy(g => g.Key)
                .Select(g => new { label = FormatDay(g.Key), value = Math.Round(g.Sum(x => x.Row.RamFreedMb), 1) })
                .ToList();
            double cumulative = 0;
            var ramHistory = dailyRam.Select(x => new { x.label, value = Math.Round(cumulative += x.value, 1) }).ToList();
            var actions = rows.GroupBy(x => x.ActionType)
                .Select(g => new
                {
                    type = g.Key,
                    count = g.Sum(x => x.Count),
                    predictedCount = g.Sum(x => x.PredictedCount),
                    reactiveCount = g.Sum(x => x.Count) - g.Sum(x => x.PredictedCount),
                    deniedCount = g.Sum(x => x.DeniedCount),
                    userDeniedCount = g.Sum(x => x.UserDeniedCount),
                    expiredCount = g.Sum(x => x.ExpiredCount),
                    policyDeniedCount = g.Sum(x => x.PolicyDeniedCount),
                }).OrderByDescending(x => x.count).ToList();
            var wins = rows.GroupBy(x => x.ProcessName)
                .Select(g => new { name = g.Key, actions = g.Sum(x => x.Count), ramFreedMb = Math.Round(g.Sum(x => x.RamFreedMb), 1) })
                .OrderByDescending(x => x.ramFreedMb).ThenByDescending(x => x.actions).Take(5).ToList();
            var cpuSeconds = rows.Sum(x => x.CpuSecondsSaved);
            var cpuHistory = historyRows.GroupBy(x => x.Day).OrderBy(g => g.Key)
                .Select(g => new
                {
                    label = FormatDay(g.Key),
                    value = Math.Round(g.Sum(x => x.Row.CpuSecondsSaved) / 3600, 3),
                }).ToList();

            var totalActions = rows.Sum(x => x.Count);
            var predictedActions = rows.Sum(x => x.PredictedCount);
            var deniedActions = rows.Sum(x => x.DeniedCount);
            return Results.Json(new
            {
                totalActions,
                predictedActions,
                reactiveActions = totalActions - predictedActions,
                deniedActions,
                userDeniedActions = rows.Sum(x => x.UserDeniedCount),
                expiredActions = rows.Sum(x => x.ExpiredCount),
                policyDeniedActions = rows.Sum(x => x.PolicyDeniedCount),
                operationalPredictiveRate = totalActions > 0
                    ? Math.Round((double)predictedActions / totalActions, 4) : (double?)null,
                denialRate = totalActions + deniedActions > 0
                    ? Math.Round((double)deniedActions / (totalActions + deniedActions), 4) : (double?)null,
                appsOptimized = rows.Where(x => x.Count > 0).Select(x => x.ProcessName).Distinct(StringComparer.OrdinalIgnoreCase).Count(),
                totalRamFreedMb = Math.Round(rows.Sum(x => x.RamFreedMb), 1),
                cpuSecondsSaved = Math.Round(cpuSeconds, 1),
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

    private sealed record DailyCpu(
        DateTime Day, int Count, double Usage, double? Temperature, int Throttled);
    private sealed record DailyRam(DateTime Day, int Count, double Usage, int PageFileActive);

    private static async Task<List<(DateTime day, int score)>> ReadEfficiencyHistoryAsync(
        OpsisDbContext db, int days, bool thermalSensorValid, int tzOffsetMinutes)
    {
        const int MinSamplesPerDay = 1800; // ~30 minutes at the normal one-second cadence
        var localToday = LocalToday(tzOffsetMinutes);
        var sinceLocalDay = localToday.AddDays(-days + 1);
        var since = LocalDayStartUtc(sinceLocalDay, tzOffsetMinutes);
        var conn = await OpenAsync(db);
        var cpu = await ReadDailyCpuAsync(conn, since, tzOffsetMinutes);
        var ram = await ReadDailyRamAsync(conn, since, tzOffsetMinutes);

        var result = new List<(DateTime day, int score)>();
        for (var i = 0; i < days; i++)
        {
            var day = sinceLocalDay.AddDays(i);
            // The live 24-hour score already represents "now". Never let today's incomplete
            // calendar day masquerade as a full historical point in the sparkline.
            if (day == localToday) continue;

            var c = cpu.FirstOrDefault(x => x.Day == day);
            var r = ram.FirstOrDefault(x => x.Day == day);
            if (c is not null && c.Count < MinSamplesPerDay) c = null;
            if (r is not null && r.Count < MinSamplesPerDay) r = null;
            var score = Composite(
                c is null ? null : ScoreCpu(c.Usage, c.Throttled / (double)c.Count),
                r is null ? null : ScoreRam(r.Usage, r.PageFileActive / (double)r.Count),
                thermalSensorValid && c?.Temperature is double temperature ? ScoreThermal(temperature) : null);
            if (score is int value) result.Add((day, value));
        }
        return result;
    }

    private static string? RangeStart(string? range, int tzOffsetMinutes) => range?.ToLowerInvariant() switch
    {
        "1w" => LocalToday(tzOffsetMinutes).AddDays(-6).ToString("yyyy-MM-dd"),
        "1m" => LocalToday(tzOffsetMinutes).AddDays(-29).ToString("yyyy-MM-dd"),
        _ => null,
    };

    // offsetMinutes follows JS Date.getTimezoneOffset(): UTC minus local, in minutes.
    private static DateTime LocalToday(int offsetMinutes) =>
        DateTime.UtcNow.AddMinutes(-offsetMinutes).Date;

    private static DateTime LocalDayStartUtc(DateTime localDay, int offsetMinutes) =>
        localDay.AddMinutes(offsetMinutes);

    private static DateTime ParseDay(string iso) =>
        DateTime.TryParseExact(iso, "yyyy-MM-dd", CultureInfo.InvariantCulture,
            DateTimeStyles.None, out var day)
            ? day.Date
            : DateTime.MinValue;

    private static async Task<int> CountDistinctLocalDaysAsync(
        OpsisDbContext db, int tzOffsetMinutes)
    {
        var conn = await OpenAsync(db);
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT COUNT(DISTINCT date(Timestamp, $shift)) FROM CpuReadings;";
        AddShift(cmd, tzOffsetMinutes);
        return Convert.ToInt32(await cmd.ExecuteScalarAsync());
    }

    private static async Task<List<DailyCpu>> ReadDailyCpuAsync(
        DbConnection conn, DateTime since, int tzOffsetMinutes)
    {
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            SELECT date(Timestamp, $shift), COUNT(*), AVG(Usage),
                   AVG(CASE WHEN Temperature > 0 THEN Temperature END),
                   SUM(CASE WHEN IsThrottling = 1 THEN 1 ELSE 0 END)
            FROM CpuReadings
            WHERE Timestamp >= $since
            GROUP BY date(Timestamp, $shift);
            """;
        AddShift(cmd, tzOffsetMinutes);
        AddParameter(cmd, "$since", since);
        var result = new List<DailyCpu>();
        using var reader = await cmd.ExecuteReaderAsync();
        while (await reader.ReadAsync())
        {
            if (reader.IsDBNull(0)) continue;
            result.Add(new DailyCpu(
                ParseDay(reader.GetString(0)), Convert.ToInt32(reader.GetValue(1)),
                Convert.ToDouble(reader.GetValue(2)),
                reader.IsDBNull(3) ? null : Convert.ToDouble(reader.GetValue(3)),
                Convert.ToInt32(reader.GetValue(4))));
        }
        return result;
    }

    private static async Task<List<DailyRam>> ReadDailyRamAsync(
        DbConnection conn, DateTime since, int tzOffsetMinutes)
    {
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            SELECT date(Timestamp, $shift), COUNT(*), AVG(UsagePercentage),
                   SUM(CASE WHEN IsPageFileActive = 1 THEN 1 ELSE 0 END)
            FROM RamReadings
            WHERE Timestamp >= $since
            GROUP BY date(Timestamp, $shift);
            """;
        AddShift(cmd, tzOffsetMinutes);
        AddParameter(cmd, "$since", since);
        var result = new List<DailyRam>();
        using var reader = await cmd.ExecuteReaderAsync();
        while (await reader.ReadAsync())
        {
            if (reader.IsDBNull(0)) continue;
            result.Add(new DailyRam(
                ParseDay(reader.GetString(0)), Convert.ToInt32(reader.GetValue(1)),
                Convert.ToDouble(reader.GetValue(2)), Convert.ToInt32(reader.GetValue(3))));
        }
        return result;
    }

    private static void AddShift(DbCommand cmd, int tzOffsetMinutes) =>
        AddParameter(cmd, "$shift", $"{-tzOffsetMinutes} minutes");

    private static void AddParameter(DbCommand cmd, string name, object value)
    {
        var parameter = cmd.CreateParameter();
        parameter.ParameterName = name;
        parameter.Value = value;
        cmd.Parameters.Add(parameter);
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
