using System.Data;
using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using Opsis.Backend.Storage;

namespace Opsis.Backend.Services;

public sealed class DatabaseOptimizationService : BackgroundService
{
    private const int RawRetentionDays = 14;
    private const int RawAnomalyRetentionDays = 90;
    private readonly IDbContextFactory<OpsisDbContext> _factory;
    private readonly ILogger<DatabaseOptimizationService> _logger;
    private readonly SystemOperationCoordinator _operations;
    private readonly Channel<IAsyncDisposable> _requests = Channel.CreateBounded<IAsyncDisposable>(1);
    private int _queuedOrRunning;

    public DatabaseOptimizationService(
        IDbContextFactory<OpsisDbContext> factory,
        ILogger<DatabaseOptimizationService> logger,
        SystemOperationCoordinator operations)
    {
        _factory = factory;
        _logger = logger;
        _operations = operations;
    }

    public async Task<bool> QueueAsync(CancellationToken cancellationToken)
    {
        if (Interlocked.CompareExchange(ref _queuedOrRunning, 1, 0) != 0) return false;

        IAsyncDisposable? operation = null;
        try
        {
            // Reserve the global exclusive slot before accepting the job. This makes optimize and
            // delete mutually exclusive even for direct/stale clients, rather than quietly queueing
            // optimization behind an in-progress database deletion.
            operation = await _operations.TryAcquireAsync(
                SystemActivity.OptimizingDatabase, cancellationToken);
            if (operation is null)
            {
                Interlocked.Exchange(ref _queuedOrRunning, 0);
                return false;
            }

            await SetStateAsync("queued", null, resetCounters: true, cancellationToken);
            await _requests.Writer.WriteAsync(operation, cancellationToken);
            operation = null; // ownership moved to the background worker
            return true;
        }
        catch
        {
            Interlocked.Exchange(ref _queuedOrRunning, 0);
            throw;
        }
        finally
        {
            if (operation is not null) await operation.DisposeAsync();
        }
    }

    public async Task<object> GetStatusAsync(CancellationToken cancellationToken)
    {
        await using var db = await _factory.CreateDbContextAsync(cancellationToken);
        var state = await db.DatabaseOptimizationStates.AsNoTracking()
            .SingleAsync(x => x.Id == 1, cancellationToken);
        return new
        {
            state.Status,
            state.StartedAt,
            state.CompletedAt,
            state.CurrentDay,
            state.DaysProcessed,
            state.RowsDeleted,
            state.Error,
            rawRetentionDays = RawRetentionDays,
            rawAnomalyRetentionDays = RawAnomalyRetentionDays
        };
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await RecoverInterruptedJobAsync(stoppingToken);

        await foreach (var operation in _requests.Reader.ReadAllAsync(stoppingToken))
        {
            await using var operationLease = operation;
            try
            {
                await OptimizeAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception exception)
            {
                _logger.LogError(exception, "Database optimization failed");
                await SetStateAsync("failed", exception.Message, resetCounters: false, CancellationToken.None);
            }
            finally
            {
                Interlocked.Exchange(ref _queuedOrRunning, 0);
            }
        }
    }

    private async Task RecoverInterruptedJobAsync(CancellationToken cancellationToken)
    {
        await using var db = await _factory.CreateDbContextAsync(cancellationToken);
        var status = await db.DatabaseOptimizationStates.AsNoTracking()
            .Where(x => x.Id == 1)
            .Select(x => x.Status)
            .SingleAsync(cancellationToken);
        if (status is not ("queued" or "running")) return;

        Interlocked.Exchange(ref _queuedOrRunning, 1);
        var operation = await _operations.AcquireAsync(
            SystemActivity.OptimizingDatabase, cancellationToken);
        try
        {
            await _requests.Writer.WriteAsync(operation, cancellationToken);
        }
        catch
        {
            await operation.DisposeAsync();
            Interlocked.Exchange(ref _queuedOrRunning, 0);
            throw;
        }
        _logger.LogInformation("Resuming interrupted database optimization");
    }

    private async Task OptimizeAsync(CancellationToken cancellationToken)
    {
        _logger.LogInformation("Starting database optimization");
        await SetStateAsync("running", null, resetCounters: false, cancellationToken);

        var cutoffDay = DateTime.UtcNow.Date.AddDays(-RawRetentionDays);
        var anomalyCutoff = DateTime.UtcNow.AddDays(-RawAnomalyRetentionDays);

        while (!cancellationToken.IsCancellationRequested)
        {
            await using var db = await _factory.CreateDbContextAsync(cancellationToken);
            var day = await FindNextDayAsync(db, cutoffDay, cancellationToken);
            if (day is null) break;

            await db.DatabaseOptimizationStates.Where(x => x.Id == 1)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.CurrentDay, day), cancellationToken);

            var deleted = await SummarizeDayAsync(db, day, anomalyCutoff, cancellationToken);
            _logger.LogInformation("Optimized UTC day {Day}; deleted {Rows} raw rows", day, deleted);

            // Yield between write transactions so the once-per-second collector can acquire WAL's writer lock.
            await Task.Delay(TimeSpan.FromMilliseconds(250), cancellationToken);
        }

        // Per-day optimization keeps recent anomalies raw, but an already-optimized day is never
        // revisited - so anomalies that later age past the retention window would accumulate forever.
        // Sweep them here, independently of which day they belong to.
        await using (var db = await _factory.CreateDbContextAsync(cancellationToken))
        {
            var swept = await db.Database.ExecuteSqlInterpolatedAsync($"""
                DELETE FROM ProcessReadings
                WHERE (IsSuspicious = 1 OR RiskScore >= 70) AND Timestamp < {anomalyCutoff};
                """, cancellationToken);
            if (swept > 0)
                _logger.LogInformation(
                    "Swept {Rows} anomaly rows older than {Days} days", swept, RawAnomalyRetentionDays);
        }

        await using (var db = await _factory.CreateDbContextAsync(cancellationToken))
        {
            await db.DatabaseOptimizationStates.Where(x => x.Id == 1)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(x => x.Status, "completed")
                    .SetProperty(x => x.CompletedAt, DateTime.UtcNow)
                    .SetProperty(x => x.CurrentDay, (string?)null)
                    .SetProperty(x => x.Error, (string?)null), cancellationToken);
        }
        _logger.LogInformation("Database optimization completed");
    }

    private static async Task<string?> FindNextDayAsync(
        OpsisDbContext db,
        DateTime cutoffDay,
        CancellationToken cancellationToken)
    {
        var connection = db.Database.GetDbConnection();
        if (connection.State != ConnectionState.Open) await connection.OpenAsync(cancellationToken);
        await using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT candidate.Day
            FROM (
                SELECT date(Timestamp) AS Day FROM CpuReadings
                UNION SELECT date(Timestamp) FROM RamReadings
                UNION SELECT date(Timestamp) FROM GpuReadings
                UNION SELECT date(Timestamp) FROM ProcessReadings
            ) candidate
            WHERE candidate.Day < $cutoff
              AND candidate.Day NOT IN (SELECT Day FROM DatabaseOptimizationDays)
            ORDER BY candidate.Day
            LIMIT 1;
            """;
        var parameter = command.CreateParameter();
        parameter.ParameterName = "$cutoff";
        parameter.Value = cutoffDay.ToString("yyyy-MM-dd");
        command.Parameters.Add(parameter);
        return await command.ExecuteScalarAsync(cancellationToken) as string;
    }

    private static async Task<long> SummarizeDayAsync(
        OpsisDbContext db,
        string day,
        DateTime anomalyCutoff,
        CancellationToken cancellationToken)
    {
        var start = DateTime.SpecifyKind(DateTime.ParseExact(day, "yyyy-MM-dd", null), DateTimeKind.Utc);
        var end = start.AddDays(1);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR REPLACE INTO ProcessDailySummaries
            SELECT {day}, Name, COALESCE(Path, ''), ArgusEnabled, COUNT(*),
                   SUM(CpuUsage), SUM(CpuUsage * CpuUsage), MIN(CpuUsage), MAX(CpuUsage),
                   SUM(RamUsage), SUM(RamUsage * RamUsage), MIN(RamUsage), MAX(RamUsage),
                   SUM(GpuUsage), SUM(GpuUsage * GpuUsage), MIN(GpuUsage), MAX(GpuUsage),
                   SUM(RiskScore), SUM(RiskScore * RiskScore), MIN(RiskScore), MAX(RiskScore),
                   SUM(CASE WHEN IsSuspicious = 1 THEN 1 ELSE 0 END)
            FROM ProcessReadings WHERE Timestamp >= {start} AND Timestamp < {end}
            GROUP BY Name, COALESCE(Path, ''), ArgusEnabled;
            """, cancellationToken);

        await InsertSystemSummariesAsync(db, day, start, end, cancellationToken);

        long deleted = 0;
        deleted += await db.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE FROM ProcessReadings
            WHERE Timestamp >= {start} AND Timestamp < {end}
              AND (IsSuspicious = 0 AND RiskScore < 70 OR Timestamp < {anomalyCutoff});
            """, cancellationToken);
        deleted += await db.Database.ExecuteSqlInterpolatedAsync(
            $"DELETE FROM CpuReadings WHERE Timestamp >= {start} AND Timestamp < {end};", cancellationToken);
        deleted += await db.Database.ExecuteSqlInterpolatedAsync(
            $"DELETE FROM RamReadings WHERE Timestamp >= {start} AND Timestamp < {end};", cancellationToken);
        deleted += await db.Database.ExecuteSqlInterpolatedAsync(
            $"DELETE FROM GpuReadings WHERE Timestamp >= {start} AND Timestamp < {end};", cancellationToken);

        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO DatabaseOptimizationDays (Day, CompletedAt, RowsDeleted)
            VALUES ({day}, {DateTime.UtcNow}, {deleted});
            """, cancellationToken);
        await db.DatabaseOptimizationStates.Where(x => x.Id == 1)
            .ExecuteUpdateAsync(s => s
                .SetProperty(x => x.DaysProcessed, x => x.DaysProcessed + 1)
                .SetProperty(x => x.RowsDeleted, x => x.RowsDeleted + deleted), cancellationToken);

        await transaction.CommitAsync(cancellationToken);
        return deleted;
    }

    private static async Task InsertSystemSummariesAsync(
        OpsisDbContext db, string day, DateTime start, DateTime end, CancellationToken cancellationToken)
    {
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR REPLACE INTO CpuDailySummaries
            SELECT {day}, ArgusEnabled, COUNT(*), SUM(Usage), SUM(Usage * Usage), MIN(Usage), MAX(Usage),
                   SUM(Temperature), SUM(Temperature * Temperature), MIN(Temperature), MAX(Temperature),
                   SUM(CASE WHEN IsThrottling = 1 THEN 1 ELSE 0 END)
            FROM CpuReadings WHERE Timestamp >= {start} AND Timestamp < {end} GROUP BY ArgusEnabled;
            """, cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR REPLACE INTO RamDailySummaries
            SELECT {day}, ArgusEnabled, COUNT(*),
                   SUM(UsagePercentage), SUM(UsagePercentage * UsagePercentage), MIN(UsagePercentage), MAX(UsagePercentage),
                   SUM(UsedGb), SUM(UsedGb * UsedGb), MIN(UsedGb), MAX(UsedGb)
            FROM RamReadings WHERE Timestamp >= {start} AND Timestamp < {end} GROUP BY ArgusEnabled;
            """, cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR REPLACE INTO GpuDailySummaries
            SELECT {day}, ArgusEnabled, COUNT(*), SUM(Usage), SUM(Usage * Usage), MIN(Usage), MAX(Usage),
                   SUM(Temperature), SUM(Temperature * Temperature), MIN(Temperature), MAX(Temperature),
                   SUM(VRamUsagePercent), SUM(VRamUsagePercent * VRamUsagePercent), MIN(VRamUsagePercent), MAX(VRamUsagePercent)
            FROM GpuReadings WHERE Timestamp >= {start} AND Timestamp < {end} GROUP BY ArgusEnabled;
            """, cancellationToken);
    }

    private async Task SetStateAsync(
        string status, string? error, bool resetCounters, CancellationToken cancellationToken)
    {
        await using var db = await _factory.CreateDbContextAsync(cancellationToken);
        if (resetCounters)
        {
            var now = DateTime.UtcNow;
            await db.DatabaseOptimizationStates.Where(x => x.Id == 1)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(x => x.Status, status)
                    .SetProperty(x => x.StartedAt, now)
                    .SetProperty(x => x.CompletedAt, (DateTime?)null)
                    .SetProperty(x => x.CurrentDay, (string?)null)
                    .SetProperty(x => x.DaysProcessed, 0)
                    .SetProperty(x => x.RowsDeleted, 0L)
                    .SetProperty(x => x.Error, error), cancellationToken);
            return;
        }

        await db.DatabaseOptimizationStates.Where(x => x.Id == 1)
            .ExecuteUpdateAsync(s => s
                .SetProperty(x => x.Status, status)
                .SetProperty(x => x.Error, error), cancellationToken);
    }
}
