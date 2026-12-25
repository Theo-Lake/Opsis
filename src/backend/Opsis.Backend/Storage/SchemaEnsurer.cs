using System.Data;
using System.Data.Common;
using Microsoft.EntityFrameworkCore;

namespace Opsis.Backend.Storage;

// Idempotent schema top-ups run at startup, so a new column lands on the existing DB without a
// full migration (this app doesn't auto-run migrations).
public static class SchemaEnsurer
{
    private static readonly string[] Tables =
        { "CpuReadings", "RamReadings", "GpuReadings", "ProcessReadings" };

    public static void EnsureArgusLabel(IDbContextFactory<OpsisDbContext> factory)
    {
        using var db = factory.CreateDbContext();
        var conn = db.Database.GetDbConnection();
        if (conn.State != ConnectionState.Open) conn.Open();

        foreach (var table in Tables)
        {
            if (HasColumn(conn, table, "ArgusEnabled")) continue;
            using var cmd = conn.CreateCommand();
            // Historical rows predate the label - default them to Argus-on (the app's default state).
            cmd.CommandText = $"ALTER TABLE {table} ADD COLUMN ArgusEnabled INTEGER NOT NULL DEFAULT 1";
            cmd.ExecuteNonQuery();
        }
    }

    public static void EnsureDatabaseMaintenance(IDbContextFactory<OpsisDbContext> factory)
    {
        using var db = factory.CreateDbContext();
        var conn = db.Database.GetDbConnection();
        if (conn.State != ConnectionState.Open) conn.Open();

        Execute(conn, "PRAGMA journal_mode=WAL;");
        Execute(conn, "PRAGMA busy_timeout=30000;");

        Execute(conn, """
            CREATE TABLE IF NOT EXISTS ProcessDailySummaries (
                Day TEXT NOT NULL, Name TEXT NOT NULL, Path TEXT NOT NULL, ArgusEnabled INTEGER NOT NULL,
                SampleCount INTEGER NOT NULL,
                CpuSum REAL NOT NULL, CpuSumSquares REAL NOT NULL, CpuMin REAL NOT NULL, CpuMax REAL NOT NULL,
                RamSum REAL NOT NULL, RamSumSquares REAL NOT NULL, RamMin REAL NOT NULL, RamMax REAL NOT NULL,
                GpuSum REAL NOT NULL, GpuSumSquares REAL NOT NULL, GpuMin REAL NOT NULL, GpuMax REAL NOT NULL,
                RiskSum REAL NOT NULL, RiskSumSquares REAL NOT NULL, RiskMin REAL NOT NULL, RiskMax REAL NOT NULL,
                SuspiciousCount INTEGER NOT NULL,
                PRIMARY KEY (Day, Name, Path, ArgusEnabled)
            );
            """);
        Execute(conn, """
            CREATE TABLE IF NOT EXISTS CpuDailySummaries (
                Day TEXT NOT NULL, ArgusEnabled INTEGER NOT NULL, SampleCount INTEGER NOT NULL,
                UsageSum REAL NOT NULL, UsageSumSquares REAL NOT NULL, UsageMin REAL NOT NULL, UsageMax REAL NOT NULL,
                TemperatureSum REAL NOT NULL, TemperatureSumSquares REAL NOT NULL,
                TemperatureMin REAL NOT NULL, TemperatureMax REAL NOT NULL, ThrottlingCount INTEGER NOT NULL,
                PRIMARY KEY (Day, ArgusEnabled)
            );
            """);
        Execute(conn, """
            CREATE TABLE IF NOT EXISTS RamDailySummaries (
                Day TEXT NOT NULL, ArgusEnabled INTEGER NOT NULL, SampleCount INTEGER NOT NULL,
                UsageSum REAL NOT NULL, UsageSumSquares REAL NOT NULL, UsageMin REAL NOT NULL, UsageMax REAL NOT NULL,
                UsedGbSum REAL NOT NULL, UsedGbSumSquares REAL NOT NULL, UsedGbMin REAL NOT NULL, UsedGbMax REAL NOT NULL,
                PRIMARY KEY (Day, ArgusEnabled)
            );
            """);
        Execute(conn, """
            CREATE TABLE IF NOT EXISTS GpuDailySummaries (
                Day TEXT NOT NULL, ArgusEnabled INTEGER NOT NULL, SampleCount INTEGER NOT NULL,
                UsageSum REAL NOT NULL, UsageSumSquares REAL NOT NULL, UsageMin REAL NOT NULL, UsageMax REAL NOT NULL,
                TemperatureSum REAL NOT NULL, TemperatureSumSquares REAL NOT NULL,
                TemperatureMin REAL NOT NULL, TemperatureMax REAL NOT NULL,
                VramUsageSum REAL NOT NULL, VramUsageSumSquares REAL NOT NULL,
                VramUsageMin REAL NOT NULL, VramUsageMax REAL NOT NULL,
                PRIMARY KEY (Day, ArgusEnabled)
            );
            """);
        Execute(conn, """
            CREATE TABLE IF NOT EXISTS DatabaseOptimizationDays (
                Day TEXT PRIMARY KEY, CompletedAt TEXT NOT NULL, RowsDeleted INTEGER NOT NULL
            );
            """);
        Execute(conn, """
            CREATE TABLE IF NOT EXISTS DatabaseOptimizationStates (
                Id INTEGER PRIMARY KEY CHECK (Id = 1), Status TEXT NOT NULL,
                StartedAt TEXT NULL, CompletedAt TEXT NULL, CurrentDay TEXT NULL,
                DaysProcessed INTEGER NOT NULL DEFAULT 0, RowsDeleted INTEGER NOT NULL DEFAULT 0,
                Error TEXT NULL
            );
            """);
        // List every NOT NULL column explicitly: on an EF-created table (fresh install) the columns
        // have no SQL defaults, and OR IGNORE would silently swallow the constraint failure, leaving
        // no row for DatabaseOptimizationService to load.
        Execute(conn, "INSERT OR IGNORE INTO DatabaseOptimizationStates (Id, Status, DaysProcessed, RowsDeleted) VALUES (1, 'idle', 0, 0);");

        Execute(conn, """
            CREATE TABLE IF NOT EXISTS ArgusActionDaily (
                Day TEXT NOT NULL, ProcessName TEXT NOT NULL, ActionType TEXT NOT NULL,
                Count INTEGER NOT NULL, RamFreedMb REAL NOT NULL,
                CpuSecondsSaved REAL NOT NULL, PredictedCount INTEGER NOT NULL,
                DeniedCount INTEGER NOT NULL DEFAULT 0,
                UserDeniedCount INTEGER NOT NULL DEFAULT 0,
                ExpiredCount INTEGER NOT NULL DEFAULT 0,
                PolicyDeniedCount INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (Day, ProcessName, ActionType)
            );
            """);
        Execute(conn, "CREATE INDEX IF NOT EXISTS IX_ArgusActionDaily_Day ON ArgusActionDaily(Day);");
        EnsureColumn(conn, "ArgusActionDaily", "DeniedCount", "INTEGER NOT NULL DEFAULT 0");
        EnsureColumn(conn, "ArgusActionDaily", "UserDeniedCount", "INTEGER NOT NULL DEFAULT 0");
        EnsureColumn(conn, "ArgusActionDaily", "ExpiredCount", "INTEGER NOT NULL DEFAULT 0");
        EnsureColumn(conn, "ArgusActionDaily", "PolicyDeniedCount", "INTEGER NOT NULL DEFAULT 0");

        Execute(conn, "CREATE INDEX IF NOT EXISTS IX_ProcessReadings_NameTimestamp ON ProcessReadings(Name, Timestamp, ArgusEnabled);");
        Execute(conn, "CREATE INDEX IF NOT EXISTS IX_ProcessReadings_Retention ON ProcessReadings(Timestamp, IsSuspicious, RiskScore);");
    }

    private static void Execute(DbConnection connection, string sql)
    {
        using var command = connection.CreateCommand();
        command.CommandText = sql;
        command.ExecuteNonQuery();
    }

    private static bool HasColumn(DbConnection conn, string table, string column)
    {
        using var cmd = conn.CreateCommand();
        cmd.CommandText = $"PRAGMA table_info({table})";
        using var reader = cmd.ExecuteReader();
        while (reader.Read())
            if (string.Equals(reader.GetString(1), column, StringComparison.OrdinalIgnoreCase))
                return true;
        return false;
    }

    private static void EnsureColumn(DbConnection connection, string table, string column, string definition)
    {
        if (HasColumn(connection, table, column)) return;
        Execute(connection, $"ALTER TABLE {table} ADD COLUMN {column} {definition};");
    }
}
