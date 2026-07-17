using Microsoft.EntityFrameworkCore;
using Opsis.Backend.Services;
using Opsis.Backend.Storage;

namespace Opsis.Backend.TransportServices;

public static class DbEndpoint
{
    public static void DeleteDb(this WebApplication app)
    {
        app.MapDelete("/api/database", async (
            IDbContextFactory<OpsisDbContext> contextFactory,
            ILoggerFactory loggerFactory,
            SystemOperationCoordinator operations,
            CancellationToken cancellationToken) =>
        {
            var logger = loggerFactory.CreateLogger(nameof(DbEndpoint));

            // Delete is intentionally fail-fast: a destructive request should not sit invisibly
            // behind a potentially 15-minute retrain or a long optimization.
            var operation = await operations.TryAcquireAsync(
                SystemActivity.DeletingDatabase, cancellationToken);
            if (operation is null)
            {
                return Results.Conflict(new
                {
                    error = "Another system operation is already running.",
                    activeOperation = SystemActivityService.Token(operations.CurrentActivity)
                });
            }

            await using var operationLease = operation;
            try
            {
                await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
                await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

                var deletedRows = 0;
                deletedRows += await db.CpuReadings.ExecuteDeleteAsync(cancellationToken);
                deletedRows += await db.RamReadings.ExecuteDeleteAsync(cancellationToken);
                deletedRows += await db.GpuReadings.ExecuteDeleteAsync(cancellationToken);
                deletedRows += await db.ProcessReadings.ExecuteDeleteAsync(cancellationToken);

                // A reset must also drop the derived summaries + optimization tracking, otherwise
                // summarized history and per-app baselines survive a "delete everything".
                await db.ProcessDailySummaries.ExecuteDeleteAsync(cancellationToken);
                await db.CpuDailySummaries.ExecuteDeleteAsync(cancellationToken);
                await db.RamDailySummaries.ExecuteDeleteAsync(cancellationToken);
                await db.GpuDailySummaries.ExecuteDeleteAsync(cancellationToken);
                await db.DatabaseOptimizationDays.ExecuteDeleteAsync(cancellationToken);
                await db.DatabaseOptimizationStates.Where(x => x.Id == 1)
                    .ExecuteUpdateAsync(s => s
                        .SetProperty(x => x.Status, "idle")
                        .SetProperty(x => x.StartedAt, (DateTime?)null)
                        .SetProperty(x => x.CompletedAt, (DateTime?)null)
                        .SetProperty(x => x.CurrentDay, (string?)null)
                        .SetProperty(x => x.DaysProcessed, 0)
                        .SetProperty(x => x.RowsDeleted, 0L)
                        .SetProperty(x => x.Error, (string?)null), cancellationToken);

                await transaction.CommitAsync(cancellationToken);

                // Preserve the schema for active collectors while reclaiming freed disk space.
                // SQLite does not permit VACUUM within a transaction.
                await db.Database.ExecuteSqlRawAsync("VACUUM;", cancellationToken);

                logger.LogInformation(
                    "Database reset completed; deleted {DeletedRows} telemetry rows",
                    deletedRows);

                return Results.Ok(new { deletedRows });
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                return Results.StatusCode(StatusCodes.Status499ClientClosedRequest);
            }
            catch (Exception exception)
            {
                logger.LogError(exception, "Database reset failed");
                return Results.Problem(
                    title: "Database reset failed",
                    statusCode: StatusCodes.Status500InternalServerError);
            }
        });
    }

    public static void OptimizeDb(this WebApplication app)
    {
        app.MapPost("/api/database/optimize", async (
            DatabaseOptimizationService optimizer,
            CancellationToken cancellationToken) =>
        {
            var queued = await optimizer.QueueAsync(cancellationToken);
            return queued
                ? Results.Accepted("/api/database/optimize/status", new { status = "queued" })
                : Results.Conflict(new { error = "Database optimization or another system operation is already running." });
        });

        app.MapGet("/api/database/optimize/status", async (
            DatabaseOptimizationService optimizer,
            CancellationToken cancellationToken) =>
            Results.Ok(await optimizer.GetStatusAsync(cancellationToken)));
    }
    
}
