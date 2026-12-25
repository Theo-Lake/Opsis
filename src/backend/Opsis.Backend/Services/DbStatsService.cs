using System.Collections.Concurrent;
using System.Data;
using System.Data.Common;
using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Opsis.Backend.Storage;

namespace Opsis.Backend.Services;

// The Database page's stats (counts, size, shares) + trends are expensive on a multi-million-row DB
// (COUNT / GROUP BY = full scans). This caches them with stale-while-revalidate: requests get the
// last snapshot instantly, and a background refresh runs only when the cache is older than the TTL.
// It also ensures a Timestamp index exists so the recompute itself is cheap.
public class DbStatsService
{
    private readonly IDbContextFactory<OpsisDbContext> _factory;
    private readonly ILogger<DbStatsService> _logger;
    private static readonly TimeSpan Ttl = TimeSpan.FromSeconds(30);

    private static readonly string[] TableNames =
        { "CpuReadings", "RamReadings", "GpuReadings", "ProcessReadings" };

    private record Cache(object Stats, object Trends, DateTime At);
    private readonly ConcurrentDictionary<int, Cache> _cache = new();
    private int _refreshing;   // 0/1 guard so only one background refresh runs at a time
    private bool _indexed;

    public DbStatsService(IDbContextFactory<OpsisDbContext> factory, ILogger<DbStatsService> logger)
    {
        _factory = factory;
        _logger = logger;
    }

    public void MapEndpoint(WebApplication app)
    {
        // Serve the cached snapshot instantly; trigger a background refresh if it's stale/missing.
        app.MapGet("/api/db/stats", () =>
        {
            var snap = Read(0);
            return snap is null ? Results.StatusCode(503) : Results.Json(snap.Stats);
        });

        app.MapGet("/api/db/trends", (int days = 30, int tzOffsetMinutes = 0) =>
        {
            var snap = Read(NormalizeOffset(tzOffsetMinutes));
            return snap is null ? Results.StatusCode(503) : Results.Json(snap.Trends);
        });
    }

    // Warm the cache at startup so the first Database-page load is already instant.
    public void Warm() => Kick(0);

    public object? ReportSnapshot()
    {
        var snapshot = Read(0);
        return snapshot is null ? null : new { stats = snapshot.Stats, trends = snapshot.Trends };
    }

    private Cache? Read(int tzOffsetMinutes)
    {
        _cache.TryGetValue(tzOffsetMinutes, out var c);
        if (c is null || DateTime.UtcNow - c.At >= Ttl) Kick(tzOffsetMinutes);
        return c;
    }

    private void Kick(int tzOffsetMinutes)
    {
        if (Interlocked.CompareExchange(ref _refreshing, 1, 0) != 0) return;   // one at a time
        _ = Task.Run(async () =>
        {
            try { await RefreshAsync(tzOffsetMinutes); }
            catch (Exception e) { _logger.LogError(e, "DB stats refresh failed"); }
            finally { Interlocked.Exchange(ref _refreshing, 0); }
        });
    }

    private async Task RefreshAsync(int tzOffsetMinutes)
    {
        await using var db = await _factory.CreateDbContextAsync();
        await EnsureIndexesAsync(db);

        var hourAgo = DateTime.UtcNow.AddHours(-1);
        var counts = new Dictionary<string, int>();
        long total = 0, lastHour = 0;
        foreach (var name in TableNames)
        {
            var c = await TotalAsync(db, name);
            counts[name] = c;
            total += c;
            lastHour += await LastHourAsync(db, name, hourAgo);
        }

        var sizeBytes = await DbSizeBytesAsync(db);

        var tables = TableNames.Select(name => new
        {
            name,
            rowCount = counts[name],
            storageBytes = total > 0 ? (long)(sizeBytes * ((double)counts[name] / total)) : 0,
            percentage = total > 0 ? Math.Round(100.0 * counts[name] / total, 1) : 0,
        }).ToList();

        var stats = new
        {
            sizeBytes,
            totalRecords = total,
            rowsLastHour = lastHour,
            storageLastHourBytes = total > 0 ? (long)(sizeBytes * ((double)lastHour / total)) : 0,
            tables,
        };

        // Trends: cumulative records (exact) + storage (estimated) per day, last 60 days.
        var perDay = new Dictionary<string, long>();
        foreach (var name in TableNames)
            foreach (var (day, count) in await CountByDayAsync(db, name, tzOffsetMinutes))
                perDay[day] = perDay.GetValueOrDefault(day) + count;

        var bytesPerRow = total > 0 ? (double)sizeBytes / total : 0;
        long cumulative = 0;
        var points = perDay.OrderBy(kv => kv.Key, StringComparer.Ordinal)
            .Select(kv => (day: kv.Key, total: cumulative += kv.Value))
            .TakeLast(60)
            .ToList();

        var records = points.Select(p => new
        {
            date = FormatDay(p.day),
            value = p.total,
            label = FormatCount(p.total),
        }).ToList();
        var storage = points.Select(p =>
        {
            var mb = p.total * bytesPerRow / (1024 * 1024);
            return new { date = FormatDay(p.day), value = Math.Round(mb, 1), label = FormatMb(mb) };
        }).ToList();

        _cache[tzOffsetMinutes] = new Cache(stats, new { records, storage }, DateTime.UtcNow);
    }

    // ── queries ──────────────────────────────────────────────────────

    private async Task EnsureIndexesAsync(OpsisDbContext db)
    {
        if (_indexed) return;
        var conn = await OpenAsync(db);
        using var cmd = conn.CreateCommand();
        foreach (var name in TableNames)
        {
            cmd.CommandText =
                $"CREATE INDEX IF NOT EXISTS ix_{name.ToLowerInvariant()}_ts ON {name}(Timestamp)";
            await cmd.ExecuteNonQueryAsync();
        }
        _indexed = true;
    }

    private static Task<int> TotalAsync(OpsisDbContext db, string name) => name switch
    {
        "CpuReadings" => db.CpuReadings.CountAsync(),
        "RamReadings" => db.RamReadings.CountAsync(),
        "GpuReadings" => db.GpuReadings.CountAsync(),
        "ProcessReadings" => db.ProcessReadings.CountAsync(),
        _ => Task.FromResult(0),
    };

    private static Task<int> LastHourAsync(OpsisDbContext db, string name, DateTime cutoff) => name switch
    {
        "CpuReadings" => db.CpuReadings.CountAsync(x => x.Timestamp >= cutoff),
        "RamReadings" => db.RamReadings.CountAsync(x => x.Timestamp >= cutoff),
        "GpuReadings" => db.GpuReadings.CountAsync(x => x.Timestamp >= cutoff),
        "ProcessReadings" => db.ProcessReadings.CountAsync(x => x.Timestamp >= cutoff),
        _ => Task.FromResult(0),
    };

    private static async Task<long> DbSizeBytesAsync(OpsisDbContext db)
    {
        var conn = await OpenAsync(db);
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "PRAGMA page_count;";
        var pageCount = Convert.ToInt64(await cmd.ExecuteScalarAsync());
        cmd.CommandText = "PRAGMA page_size;";
        var pageSize = Convert.ToInt64(await cmd.ExecuteScalarAsync());
        return pageCount * pageSize;
    }

    private static async Task<List<(string day, long count)>> CountByDayAsync(
        OpsisDbContext db, string table, int tzOffsetMinutes)
    {
        var conn = await OpenAsync(db);
        using var cmd = conn.CreateCommand();
        cmd.CommandText = $"SELECT date(Timestamp, $shift) d, COUNT(*) c FROM {table} GROUP BY d";
        var shift = cmd.CreateParameter();
        shift.ParameterName = "$shift";
        shift.Value = $"{-tzOffsetMinutes} minutes";
        cmd.Parameters.Add(shift);
        using var reader = await cmd.ExecuteReaderAsync();
        var list = new List<(string, long)>();
        while (await reader.ReadAsync())
        {
            if (reader.IsDBNull(0)) continue;
            list.Add((reader.GetString(0), Convert.ToInt64(reader.GetValue(1))));
        }
        return list;
    }

    private static int NormalizeOffset(int offsetMinutes) => Math.Clamp(offsetMinutes, -840, 840);

    private static async Task<DbConnection> OpenAsync(OpsisDbContext db)
    {
        var conn = db.Database.GetDbConnection();
        if (conn.State != ConnectionState.Open) await conn.OpenAsync();
        return conn;
    }

    private static string FormatDay(string iso) =>
        DateTime.TryParse(iso, CultureInfo.InvariantCulture, DateTimeStyles.None, out var dt)
            ? dt.ToString("MMM d", CultureInfo.InvariantCulture)
            : iso;

    private static string FormatCount(long n) => n switch
    {
        >= 1_000_000 => (n / 1_000_000.0).ToString("0.#", CultureInfo.InvariantCulture) + "M",
        >= 1_000 => (n / 1_000.0).ToString("0.#", CultureInfo.InvariantCulture) + "K",
        _ => n.ToString(CultureInfo.InvariantCulture),
    };

    private static string FormatMb(double mb) => mb >= 1024
        ? (mb / 1024).ToString("0.##", CultureInfo.InvariantCulture) + " GB"
        : mb.ToString("0.#", CultureInfo.InvariantCulture) + " MB";
}
