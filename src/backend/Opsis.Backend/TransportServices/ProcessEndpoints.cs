using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Opsis.Backend.Management;
using Opsis.Backend.Storage;

namespace Opsis.Backend.TransportServices;

public static class ProcessEndpoints
{
    public record SetPriorityRequest(ProcessPriorityClass Priority);

    public static void MapProcessEndpoints(this WebApplication app)
    {
        app.MapGet("/api/history/processes", async (IDbContextFactory<OpsisDbContext> factory, int? limit) =>
        {
            await using var db = await factory.CreateDbContextAsync();
            var query = db.ProcessReadings.OrderByDescending(r => r.Timestamp);
            return limit.HasValue ? await query.Take(limit.Value).ToListAsync() : await query.ToListAsync();
        });

        // Lightweight picker catalog: names Opsis observed while it was running. Distinct names
        // avoid sending the potentially very large raw process-history table to the frontend.
        app.MapGet("/api/process/catalog", async (
            IDbContextFactory<OpsisDbContext> factory,
            CancellationToken cancellationToken) =>
        {
            await using var db = await factory.CreateDbContextAsync(cancellationToken);
            var names = await db.ProcessReadings.AsNoTracking()
                .Where(process => process.Name != "")
                .Select(process => process.Name)
                .Distinct()
                .OrderBy(name => name)
                .ToListAsync(cancellationToken);
            return Results.Ok(names.Select(name => new { name }));
        });

        app.MapPost("/api/process/{pid}/suspend", (int pid, IProcessManager processManager) =>
        {
            processManager.suspendProcessById(pid);
            return Results.Ok();
        });

        app.MapPost("/api/process/{pid}/resume", (int pid, IProcessManager processManager) =>
        {
            processManager.resumeProcessById(pid);
            return Results.Ok();
        });
        app.MapPost("/api/process/{pid}/kill", (int pid, IProcessManager processManager) =>
        {
                processManager.killProcessById(pid);
                return Results.Ok();
        });
        app.MapPost("/api/process/{pid}/setPriority", (int pid, SetPriorityRequest body, IProcessManager processManager) =>
        {
            processManager.setPriorityProcessById(pid, body.Priority);
            return Results.Ok();
        });
        app.MapPost("/api/process/{pid}/restorePriority", (int pid, IProcessManager processManager) =>
        {
            processManager.restorePriorityProcessById(pid);
            return Results.Ok();
        });
        app.MapPost("/api/process/{pid}/openLocation", (int pid, IProcessManager processManager) =>
        {
            processManager.openLocationbyId(pid);
            return Results.Ok();
        });
        app.MapPost("/api/process/{pid}/copyPath", (int pid, IProcessManager processManager) =>
        {
            var path = processManager.copyPathbyId(pid);
            return Results.Ok(new { path });
        });
    }
}
