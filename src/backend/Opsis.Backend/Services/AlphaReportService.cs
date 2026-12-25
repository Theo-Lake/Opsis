using System.Data;
using System.Data.Common;
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Opsis.Backend.Collectors.CPU;
using Opsis.Backend.Collectors.GPU;
using Opsis.Backend.Collectors.RAM;
using Opsis.Backend.Storage;
using Opsis.Backend.TransportServices;

namespace Opsis.Backend.Services;

public sealed class AlphaReportService
{
    private const string SchemaName = "opsis-alpha-effectiveness-report";
    private static readonly string IdentityPath =
        Path.Combine(Directory.GetCurrentDirectory(), "alpha_tester.json");

    private readonly IDbContextFactory<OpsisDbContext> _factory;
    private readonly ICpuCollector _cpu;
    private readonly IRamCollector _ram;
    private readonly IGpuCollector _gpu;
    private readonly MlEndpoint _ml;
    private readonly RetrainScheduler _retrain;
    private readonly MonitoringState _state;
    private readonly DbStatsService _dbStats;
    private readonly ILogger<AlphaReportService> _logger;
    private readonly TesterIdentity _identity;

    public AlphaReportService(
        IDbContextFactory<OpsisDbContext> factory,
        ICpuCollector cpu,
        IRamCollector ram,
        IGpuCollector gpu,
        MlEndpoint ml,
        RetrainScheduler retrain,
        MonitoringState state,
        DbStatsService dbStats,
        ILogger<AlphaReportService> logger)
    {
        _factory = factory;
        _cpu = cpu;
        _ram = ram;
        _gpu = gpu;
        _ml = ml;
        _retrain = retrain;
        _state = state;
        _dbStats = dbStats;
        _logger = logger;
        _identity = LoadOrCreateIdentity();
    }

    public void MapEndpoint(WebApplication app) =>
        app.MapGet("/api/alpha/report", BuildAsync);

    public async Task<object> BuildAsync(CancellationToken cancellationToken)
    {
        await using var db = await _factory.CreateDbContextAsync(cancellationToken);
        var connection = db.Database.GetDbConnection();
        if (connection.State != ConnectionState.Open) await connection.OpenAsync(cancellationToken);

        // All DB-backed blocks are read under one SQLite read transaction, so an action or
        // telemetry tick cannot make different sections describe different instants.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var dbTransaction = transaction.GetDbTransaction();
        var coverage = await ReadDailyCoverageAsync(connection, dbTransaction, cancellationToken);
        var impact = await ReadImpactAsync(db, cancellationToken);
        var risk = await ReadRiskAsync(connection, dbTransaction, cancellationToken);
        var thermal = await ReadThermalValidityAsync(connection, dbTransaction, cancellationToken);
        var efficiency = await ReadEfficiencyAsync(db, cancellationToken);
        var distributions = await ReadDistributionsAsync(connection, dbTransaction, cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        var model = await _ml.ProbeModelMetricsAsync(cancellationToken);
        var rowsOn = coverage.Sum(x => x.RowsOn);
        var rowsOff = coverage.Sum(x => x.RowsOff);
        var onHours = Math.Round(rowsOn / 3600.0, 2);
        var offHours = Math.Round(rowsOff / 3600.0, 2);
        var interleavedDays = coverage.Count(x => x.RowsOn > 0 && x.RowsOff > 0);
        var warnings = QualityWarnings(coverage, impact, thermal, model, offHours, interleavedDays);
        var firstTelemetryDay = coverage.FirstOrDefault()?.Day;
        var lastTelemetryDay = coverage.LastOrDefault()?.Day;

        return new
        {
            schema = SchemaName,
            schemaVersion = 2,
            exportedAtUtc = DateTime.UtcNow,
            testerId = _identity.TesterId,
            machine = _identity.Machine,
            database = _dbStats.ReportSnapshot(),
            coverage = new
            {
                estimatedArgusOnHours = onHours,
                estimatedArgusOffHours = offHours,
                coverageEstimateBasis = "CPU sample count / expected 1 Hz sampling",
                telemetryCoverage = new
                {
                    firstDay = firstTelemetryDay,
                    lastDay = lastTelemetryDay,
                    coveredDays = coverage.Count,
                    interleavedDays,
                },
                ledgerCoverage = impact.LedgerCoverage,
            },
            dailyCoverage = coverage,
            analytics = new
            {
                comparison = BuildComparison(coverage),
                series = BuildSeries(coverage),
                distribution = distributions,
                maturity = new
                {
                    daysOfData = coverage.Count,
                    baselineHours = offHours,
                    percentReady = Math.Min(100, (int)Math.Round(coverage.Count / 14.0 * 100)),
                },
                efficiency,
                impact = impact.Value,
                thermal,
            },
            argus = new
            {
                modelMetrics = model.Metrics,
                scorerReachable = model.ScorerReachable,
                modelMetricsStatus = model.Status,
                modelMetricsReason = model.Reason,
                retrainSchedule = _retrain.Snapshot(),
            },
            risk,
            currentState = new
            {
                isRunning = _state.IsRunning,
                argusEnabled = _state.ArgusEnabled,
                safeMode = _state.SafeMode,
                storageEnabled = _state.StorageEnabled,
                watchdogEnabled = _state.WatchdogEnabled,
                watchdogMinutes = _state.WatchdogMinutes,
            },
            quality = new
            {
                comparisonReady = offHours >= 10 && interleavedDays >= 2,
                warnings,
            },
        };
    }

    private TesterIdentity LoadOrCreateIdentity()
    {
        try
        {
            if (File.Exists(IdentityPath))
            {
                var existing = JsonSerializer.Deserialize<TesterIdentity>(File.ReadAllText(IdentityPath));
                if (existing is not null && existing.TesterId != Guid.Empty) return existing;
            }
        }
        catch (Exception exception)
        {
            _logger.LogWarning(exception, "Could not load alpha tester identity; creating a new one");
        }

        var identity = new TesterIdentity(
            Guid.NewGuid(),
            DateTime.UtcNow,
            new MachineProfile(
                _cpu.GetProcessorName(),
                Environment.ProcessorCount,
                Math.Round(_ram.GetTotalRam(), 1),
                _gpu.GetGpuName(),
                RuntimeInformation.OSDescription));
        try
        {
            File.WriteAllText(IdentityPath, JsonSerializer.Serialize(identity));
        }
        catch (Exception exception)
        {
            _logger.LogWarning(exception, "Could not persist alpha tester identity");
        }
        return identity;
    }

    private static async Task<List<DailyCoverage>> ReadDailyCoverageAsync(
        DbConnection connection, DbTransaction transaction, CancellationToken cancellationToken)
    {
        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = """
            WITH cpu_parts AS (
                SELECT date(Timestamp) Day, ArgusEnabled, COUNT(*) N, SUM(Usage) UsageSum, 0.0 TempSum
                FROM CpuReadings GROUP BY Day, ArgusEnabled
                UNION ALL
                SELECT Day, ArgusEnabled, SampleCount, UsageSum, TemperatureSum FROM CpuDailySummaries
            ), cpu AS (
                SELECT Day, ArgusEnabled, SUM(N) N, SUM(UsageSum) UsageSum FROM cpu_parts GROUP BY Day, ArgusEnabled
            ), ram_parts AS (
                SELECT date(Timestamp) Day, ArgusEnabled, COUNT(*) N, SUM(UsagePercentage) UsageSum
                FROM RamReadings GROUP BY Day, ArgusEnabled
                UNION ALL
                SELECT Day, ArgusEnabled, SampleCount, UsageSum FROM RamDailySummaries
            ), ram AS (
                SELECT Day, ArgusEnabled, SUM(N) N, SUM(UsageSum) UsageSum FROM ram_parts GROUP BY Day, ArgusEnabled
            ), gpu_parts AS (
                SELECT date(Timestamp) Day, ArgusEnabled, COUNT(*) N, SUM(Usage) UsageSum, SUM(Temperature) TempSum
                FROM GpuReadings GROUP BY Day, ArgusEnabled
                UNION ALL
                SELECT Day, ArgusEnabled, SampleCount, UsageSum, TemperatureSum FROM GpuDailySummaries
            ), gpu AS (
                SELECT Day, ArgusEnabled, SUM(N) N, SUM(UsageSum) UsageSum, SUM(TempSum) TempSum
                FROM gpu_parts GROUP BY Day, ArgusEnabled
            ), keys AS (
                SELECT Day, ArgusEnabled FROM cpu UNION SELECT Day, ArgusEnabled FROM ram UNION SELECT Day, ArgusEnabled FROM gpu
            )
            SELECT k.Day, k.ArgusEnabled,
                   COALESCE(c.N, 0), c.UsageSum,
                   COALESCE(r.N, 0), r.UsageSum,
                   COALESCE(g.N, 0), g.UsageSum, g.TempSum
            FROM keys k
            LEFT JOIN cpu c ON c.Day=k.Day AND c.ArgusEnabled=k.ArgusEnabled
            LEFT JOIN ram r ON r.Day=k.Day AND r.ArgusEnabled=k.ArgusEnabled
            LEFT JOIN gpu g ON g.Day=k.Day AND g.ArgusEnabled=k.ArgusEnabled
            ORDER BY k.Day, k.ArgusEnabled;
            """;

        var states = new List<DailyState>();
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        while (await reader.ReadAsync(cancellationToken))
        {
            states.Add(new DailyState(
                reader.GetString(0), reader.GetBoolean(1), reader.GetInt64(2),
                NullableDouble(reader, 3), reader.GetInt64(4), NullableDouble(reader, 5),
                reader.GetInt64(6), NullableDouble(reader, 7), NullableDouble(reader, 8)));
        }

        return states.GroupBy(x => x.Day).OrderBy(x => x.Key, StringComparer.Ordinal)
            .Select(group => DailyCoverage.From(group.Key,
                group.FirstOrDefault(x => x.ArgusEnabled),
                group.FirstOrDefault(x => !x.ArgusEnabled)))
            .ToList();
    }

    private static async Task<ImpactResult> ReadImpactAsync(
        OpsisDbContext db, CancellationToken cancellationToken)
    {
        var rows = await db.ArgusActionDaily.AsNoTracking().ToListAsync(cancellationToken);
        var total = rows.Sum(x => x.Count);
        var predicted = rows.Sum(x => x.PredictedCount);
        var denied = rows.Sum(x => x.DeniedCount);
        double cumulativeRam = 0;
        var actions = rows.GroupBy(x => x.ActionType).Select(g => new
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
        var value = new
        {
            totalActions = total,
            predictedActions = predicted,
            reactiveActions = total - predicted,
            deniedActions = denied,
            userDeniedActions = rows.Sum(x => x.UserDeniedCount),
            expiredActions = rows.Sum(x => x.ExpiredCount),
            policyDeniedActions = rows.Sum(x => x.PolicyDeniedCount),
            operationalPredictiveRate = total > 0 ? Math.Round((double)predicted / total, 4) : (double?)null,
            denialRate = total + denied > 0 ? Math.Round((double)denied / (total + denied), 4) : (double?)null,
            totalRamFreedMb = Math.Round(rows.Sum(x => x.RamFreedMb), 1),
            cpuSecondsSaved = Math.Round(rows.Sum(x => x.CpuSecondsSaved), 1),
            appsOptimized = rows.Where(x => x.Count > 0).Select(x => x.ProcessName)
                .Distinct(StringComparer.OrdinalIgnoreCase).Count(),
            ramHistory = rows.GroupBy(x => x.Day).OrderBy(x => x.Key, StringComparer.Ordinal)
                .Select(g => new
                {
                    day = g.Key,
                    value = Math.Round(cumulativeRam += g.Sum(x => x.RamFreedMb), 1),
                }).ToList(),
            cpuHistory = rows.GroupBy(x => x.Day).OrderBy(x => x.Key, StringComparer.Ordinal)
                .Select(g => new { day = g.Key, cpuSecondsSaved = Math.Round(g.Sum(x => x.CpuSecondsSaved), 1) }).ToList(),
            actions,
            wins = rows.GroupBy(x => x.ProcessName)
                .Select(g => new { name = g.Key, actions = g.Sum(x => x.Count), ramFreedMb = Math.Round(g.Sum(x => x.RamFreedMb), 1) })
                .OrderByDescending(x => x.ramFreedMb).ThenByDescending(x => x.actions).Take(5),
        };
        var days = rows.Select(x => x.Day).OrderBy(x => x, StringComparer.Ordinal).ToList();
        var ledger = new { firstDay = days.FirstOrDefault(), lastDay = days.LastOrDefault(), coveredDays = days.Distinct().Count() };
        return new(value, ledger, denied, total);
    }

    private async Task<object> ReadRiskAsync(
        DbConnection connection, DbTransaction transaction, CancellationToken cancellationToken)
    {
        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = """
            SELECT Day, MAX(Peak) FROM (
                SELECT date(Timestamp) Day, MAX(RiskScore) Peak FROM ProcessReadings GROUP BY Day
                UNION ALL SELECT Day, MAX(RiskMax) Peak FROM ProcessDailySummaries GROUP BY Day
            ) GROUP BY Day ORDER BY Day;
            """;
        var peaks = new Dictionary<string, double>(StringComparer.Ordinal);
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        while (await reader.ReadAsync(cancellationToken))
            peaks[reader.GetString(0)] = Convert.ToDouble(reader.GetValue(1));

        var since = DateTime.UtcNow.Date.AddDays(-27);
        var labels = new List<string>();
        var trendData = new List<double>();
        var heatmap = new List<int>();
        for (var offset = 0; offset < 28; offset++)
        {
            var day = since.AddDays(offset);
            var peak = peaks.GetValueOrDefault(day.ToString("yyyy-MM-dd"));
            labels.Add(day.ToString("yyyy-MM-dd"));
            trendData.Add(Math.Round(peak));
            heatmap.Add(peak <= 0 ? 0 : peak < 40 ? 1 : peak < 70 ? 2 : peak < 85 ? 3 : 4);
        }

        await using var summaryCommand = connection.CreateCommand();
        summaryCommand.Transaction = transaction;
        summaryCommand.CommandText = """
            SELECT COUNT(DISTINCT Name) FROM ProcessReadings
            WHERE Timestamp >= $today AND RiskScore >= 70;
            """;
        var parameter = summaryCommand.CreateParameter();
        parameter.ParameterName = "$today";
        parameter.Value = DateTime.UtcNow.Date;
        summaryCommand.Parameters.Add(parameter);
        var risksFound = Convert.ToInt32(await summaryCommand.ExecuteScalarAsync(cancellationToken));

        return new
        {
            trend = new { labels, data = trendData },
            heatmap = new { data = heatmap },
            summary = new { risksFound, threatsNeutralized = _state.ThreatsNeutralizedToday },
        };
    }

    private async Task<object> ReadThermalValidityAsync(
        DbConnection connection, DbTransaction transaction, CancellationToken cancellationToken)
    {
        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = """
            SELECT SUM(N), SUM(S), SUM(SS) FROM (
                SELECT COUNT(*) N, SUM(Temperature) S, SUM(Temperature * Temperature) SS FROM CpuReadings WHERE Temperature > 0
                UNION ALL SELECT SUM(SampleCount), SUM(TemperatureSum), SUM(TemperatureSumSquares) FROM CpuDailySummaries
            );
            """;
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        await reader.ReadAsync(cancellationToken);
        var count = reader.IsDBNull(0) ? 0 : reader.GetInt64(0);
        var sum = reader.IsDBNull(1) ? 0 : reader.GetDouble(1);
        var sumSquares = reader.IsDBNull(2) ? 0 : reader.GetDouble(2);
        var variance = count > 1 ? Math.Max(0, sumSquares / count - Math.Pow(sum / count, 2)) : 0;
        var source = _cpu.GetTemperatureSource();
        var valid = source == "libre-hardware-monitor" && variance > 0.01;
        var average = count > 0 ? sum / count : 0;
        return new
        {
            thermalSensorValid = valid,
            source,
            storedSampleCount = count,
            storedStandardDeviation = Math.Round(Math.Sqrt(variance), 3),
            thermalSubScore = valid
                ? (int?)Math.Round(Math.Clamp((90 - average) / 45 * 100, 0, 100))
                : null,
        };
    }

    private static object BuildComparison(IReadOnlyCollection<DailyCoverage> days)
    {
        static double? Weighted(IEnumerable<(long count, double? avg)> values)
        {
            var usable = values.Where(x => x.count > 0 && x.avg.HasValue).ToList();
            var count = usable.Sum(x => x.count);
            return count == 0 ? null : Math.Round(usable.Sum(x => x.avg!.Value * x.count) / count, 3);
        }
        return new
        {
            metrics = new object[]
            {
                new { key="avgCpu", on=Weighted(days.Select(x => (x.RowsOn, x.AvgCpuOn))), off=Weighted(days.Select(x => (x.RowsOff, x.AvgCpuOff))) },
                new { key="avgRam", on=Weighted(days.Select(x => (x.RamRowsOn, x.AvgRamOn))), off=Weighted(days.Select(x => (x.RamRowsOff, x.AvgRamOff))) },
                new { key="avgGpu", on=Weighted(days.Select(x => (x.GpuRowsOn, x.AvgGpuOn))), off=Weighted(days.Select(x => (x.GpuRowsOff, x.AvgGpuOff))) },
                new { key="avgGpuTemp", on=Weighted(days.Select(x => (x.GpuRowsOn, x.AvgGpuTempOn))), off=Weighted(days.Select(x => (x.GpuRowsOff, x.AvgGpuTempOff))) },
            },
        };
    }

    private static object BuildSeries(IReadOnlyCollection<DailyCoverage> days) => new
    {
        labels = days.Select(x => x.Day),
        cpu = new { withData = days.Select(x => x.AvgCpuOn), withoutData = days.Select(x => x.AvgCpuOff) },
        ram = new { withData = days.Select(x => x.AvgRamOn), withoutData = days.Select(x => x.AvgRamOff) },
        gpu = new { withData = days.Select(x => x.AvgGpuOn), withoutData = days.Select(x => x.AvgGpuOff) },
        gpuTemperature = new { withData = days.Select(x => x.AvgGpuTempOn), withoutData = days.Select(x => x.AvgGpuTempOff) },
    };

    private async Task<object> ReadEfficiencyAsync(OpsisDbContext db, CancellationToken cancellationToken)
    {
        var since = DateTime.UtcNow.AddHours(-24);
        var cpu = await db.CpuReadings.Where(x => x.Timestamp >= since)
            .GroupBy(_ => 1).Select(g => new
            {
                Count = g.Count(), Usage = g.Average(x => (double)x.Usage),
                Temperature = g.Where(x => x.Temperature > 0).Average(x => (double?)x.Temperature),
                Throttled = g.Count(x => x.IsThrottling),
            }).FirstOrDefaultAsync(cancellationToken);
        var ram = await db.RamReadings.Where(x => x.Timestamp >= since)
            .GroupBy(_ => 1).Select(g => new
            {
                Count = g.Count(), Usage = g.Average(x => (double)x.UsagePercentage),
                PageFileActive = g.Count(x => x.IsPageFileActive),
            }).FirstOrDefaultAsync(cancellationToken);
        static int Clamp(double value) => (int)Math.Round(Math.Clamp(value, 0, 100));
        var cpuScore = cpu is null ? (int?)null : Clamp(100 - cpu.Usage - 20.0 * cpu.Throttled / cpu.Count);
        var ramScore = ram is null ? (int?)null : Clamp(100 - ram.Usage - 10.0 * ram.PageFileActive / ram.Count);
        var thermalValid = _cpu.GetTemperatureSource() == "libre-hardware-monitor";
        var thermalScore = thermalValid && cpu?.Temperature is double temperature
            ? Clamp((90 - temperature) / 45 * 100) : (int?)null;
        var present = new[] { cpuScore, ramScore, thermalScore }.Where(x => x.HasValue).Select(x => x!.Value).ToList();
        return new
        {
            score = present.Count > 0 ? (int?)Math.Round(present.Average()) : null,
            subScores = new { cpu = cpuScore, ram = ramScore, thermal = thermalScore },
        };
    }

    private static async Task<object> ReadDistributionsAsync(
        DbConnection connection, DbTransaction transaction, CancellationToken cancellationToken)
    {
        async Task<object> Read(string table, string column)
        {
            var on = new long[10];
            var off = new long[10];
            await using var command = connection.CreateCommand();
            command.Transaction = transaction;
            command.CommandText = $"SELECT ArgusEnabled, CAST({column}/10 AS INT), COUNT(*) FROM {table} GROUP BY ArgusEnabled, CAST({column}/10 AS INT);";
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            while (await reader.ReadAsync(cancellationToken))
            {
                var index = Math.Clamp(Convert.ToInt32(reader.GetValue(1)), 0, 9);
                (reader.GetBoolean(0) ? on : off)[index] = reader.GetInt64(2);
            }
            return new { withBins = on, withoutBins = off };
        }

        return new
        {
            basis = "remaining raw readings; daily summaries cannot reconstruct histogram buckets",
            cpu = await Read("CpuReadings", "Usage"),
            ram = await Read("RamReadings", "UsagePercentage"),
            gpu = await Read("GpuReadings", "Usage"),
        };
    }

    private List<string> QualityWarnings(IReadOnlyList<DailyCoverage> coverage, ImpactResult impact,
        object thermalObject, ModelMetricsProbe model, double offHours, int interleavedDays)
    {
        var warnings = new List<string>();
        if (offHours < 10) warnings.Add("Argus-off coverage is below 10 estimated hours.");
        if (interleavedDays < 2) warnings.Add("Fewer than two days contain both Argus-on and Argus-off samples.");
        var offDays = coverage.Where(x => x.RowsOff > 0).Select(x => x.Day).ToList();
        if (offDays.Count > 0 && coverage.Count >= 7)
        {
            var midpoint = coverage[coverage.Count / 2].Day;
            if (offDays.All(day => string.CompareOrdinal(day, midpoint) < 0))
                warnings.Add("Argus-off samples are concentrated in the first half of telemetry coverage.");
        }
        if (!model.ScorerReachable) warnings.Add("The Python scorer was unreachable at export time.");
        else if (model.Metrics is null) warnings.Add($"Model evaluation metrics are unavailable ({model.Reason ?? model.Status}).");
        if (_cpu.GetTemperatureSource() != "libre-hardware-monitor")
            warnings.Add("CPU thermal sensor is using a fallback; thermal scoring is excluded.");
        if (_state.SafeMode) warnings.Add("Safe Mode is enabled; actions may require tester approval.");
        if (impact.Total + impact.Denied > 0 && (double)impact.Denied / (impact.Total + impact.Denied) > 0.5)
            warnings.Add("More than half of proposed Argus actions were denied.");
        if (impact.Total == 0) warnings.Add("No executed Argus actions are present in the durable ledger.");
        return warnings;
    }

    private static double? NullableDouble(DbDataReader reader, int ordinal) =>
        reader.IsDBNull(ordinal) ? null : Convert.ToDouble(reader.GetValue(ordinal));

    private sealed record TesterIdentity(Guid TesterId, DateTime CreatedAtUtc, MachineProfile Machine);
    private sealed record MachineProfile(string CpuName, int CoreCount, double TotalRamGb, string GpuName, string OsVersion);
    private sealed record DailyState(string Day, bool ArgusEnabled, long CpuCount, double? CpuSum,
        long RamCount, double? RamSum, long GpuCount, double? GpuSum, double? GpuTempSum);

    private sealed record DailyCoverage(
        string Day,
        long RowsOn, long RowsOff,
        long RamRowsOn, long RamRowsOff,
        long GpuRowsOn, long GpuRowsOff,
        double? AvgCpuOn, double? AvgCpuOff,
        double? AvgRamOn, double? AvgRamOff,
        double? AvgGpuOn, double? AvgGpuOff,
        double? AvgGpuTempOn, double? AvgGpuTempOff)
    {
        public static DailyCoverage From(string day, DailyState? on, DailyState? off) => new(
            day,
            on?.CpuCount ?? 0, off?.CpuCount ?? 0,
            on?.RamCount ?? 0, off?.RamCount ?? 0,
            on?.GpuCount ?? 0, off?.GpuCount ?? 0,
            Average(on?.CpuSum, on?.CpuCount), Average(off?.CpuSum, off?.CpuCount),
            Average(on?.RamSum, on?.RamCount), Average(off?.RamSum, off?.RamCount),
            Average(on?.GpuSum, on?.GpuCount), Average(off?.GpuSum, off?.GpuCount),
            Average(on?.GpuTempSum, on?.GpuCount), Average(off?.GpuTempSum, off?.GpuCount));

        private static double? Average(double? sum, long? count) => count is > 0 && sum.HasValue
            ? Math.Round(sum.Value / count.Value, 3) : null;
    }

    private sealed record ImpactResult(object Value, object LedgerCoverage, long Denied, long Total);
}
