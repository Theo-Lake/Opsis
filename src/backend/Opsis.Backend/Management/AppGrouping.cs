using Opsis.Backend.Models;

namespace Opsis.Backend.Management;

// Pure snapshot grouping: uses only the parent/name/path data already collected for this cycle.
public static class AppGrouping
{
    private static readonly HashSet<string> Infrastructure = new(StringComparer.OrdinalIgnoreCase)
    {
        "explorer", "services", "svchost", "wininit", "winlogon", "userinit",
        "cmd", "powershell", "pwsh", "windowsterminal",
    };

    public static void Assign(IReadOnlyList<ProcessReading> processes)
    {
        var byPid = processes
            .GroupBy(process => process.Pid)
            .ToDictionary(group => group.Key, group => group.First());

        foreach (var process in processes)
        {
            var root = FindRoot(process, byPid);
            process.AppRootPid = root.Pid;
            process.AppName = root.Name;
        }
    }

    private static ProcessReading FindRoot(
        ProcessReading process,
        IReadOnlyDictionary<int, ProcessReading> byPid)
    {
        var current = process;
        var seen = new HashSet<int> { current.Pid };

        while (current.ParentPid > 0 && byPid.TryGetValue(current.ParentPid, out var parent))
        {
            if (!seen.Add(parent.Pid) || IsInfrastructure(parent.Name))
                break;

            current = parent;
        }

        return current;
    }

    private static bool IsInfrastructure(string? name)
    {
        if (string.IsNullOrWhiteSpace(name)) return false;
        var normalized = Path.GetFileNameWithoutExtension(name.Trim());
        return Infrastructure.Contains(normalized);
    }
}
