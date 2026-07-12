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
}
