using Microsoft.EntityFrameworkCore;
using Opsis.Backend.Native;
using Opsis.Backend.Storage;

namespace Opsis.Backend.TransportServices;

public static class ProcessEndpoints
{
    public static void MapProcessEndpoints(this WebApplication app)
    {
        app.MapGet("/api/history/processes", async (IDbContextFactory<OpsisDbContext> factory, int? limit) =>
        {
            await using var db = await factory.CreateDbContextAsync();
            var query = db.ProcessReadings.OrderByDescending(r => r.Timestamp);
            return limit.HasValue ? await query.Take(limit.Value).ToListAsync() : await query.ToListAsync();
        });

        app.MapPost("/api/process/{pid}/suspend", (int pid) =>
        {
            var handle = NativeMethods.OpenProcess(NativeMethods.PROCESS_SUSPEND_RESUME, false, pid);
            if (handle == IntPtr.Zero) return Results.Problem("Access denied or process not found.");
            try
            {
                NativeMethods.NtSuspendProcess(handle);
                return Results.Ok();
            }
            finally { NativeMethods.CloseHandle(handle); }
        });

        app.MapPost("/api/process/{pid}/resume", (int pid) =>
        {
            var handle = NativeMethods.OpenProcess(NativeMethods.PROCESS_SUSPEND_RESUME, false, pid);
            if (handle == IntPtr.Zero) return Results.Problem("Access denied or process not found.");
            try
            {
                NativeMethods.NtResumeProcess(handle);
                return Results.Ok();
            }
            finally { NativeMethods.CloseHandle(handle); }
        });
    }
}
