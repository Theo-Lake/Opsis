using Opsis.Backend.Models;

namespace Opsis.Backend.Analysis;

public class ProcessAnalyzer
{
    private static readonly HashSet<string> SuspiciousParents = new(StringComparer.OrdinalIgnoreCase)
    {
        "powershell", "cmd", "wscript", "cscript", "mshta"
    };

    public ProcessReading Analyze(ProcessReading reading)
    {
        float score = 0f;

        // Unsigned binary — strongest static indicator
        if (!reading.IsSigned) score += 35f;

        if (!string.IsNullOrEmpty(reading.Path))
        {
            string pathLower = reading.Path.ToLower();
            // Execution from user-writable directories — common malware drop locations
            if (pathLower.Contains("\\temp\\") || pathLower.Contains("appdata\\roaming") ||
                pathLower.Contains("\\downloads\\") || pathLower.Contains("\\desktop\\"))
                score += 25f;
        }
        else
        {
            // Empty path — process image unreadable, possible in-memory execution
            score += 10f;
        }

        // Script interpreter spawning an executable — common initial access technique
        if (!string.IsNullOrEmpty(reading.ParentName) && SuspiciousParents.Contains(reading.ParentName))
            score += 20f;

        // Sustained high CPU from an otherwise unknown process
        if (reading.CpuUsage > 70f) score += 8f;

        // Unusually high memory consumption
        if (reading.RamUsage > 1536f) score += 5f;

        // TODO: Phase 3 — API call sequences via ETW (VirtualAllocEx + WriteProcessMemory + CreateRemoteThread)
        // TODO: Phase 3 — Process hollowing detection (memory image vs disk image mismatch)
        // TODO: Phase 3 — Registry modification attempts (HKLM writes from non-system processes)
        // TODO: Phase 3 — Startup persistence detection (Run keys, scheduled tasks)
        // TODO: Phase 2 — Network behavior (unexpected outbound connections from non-network processes)

        reading.RiskScore = Math.Min(score, 100f);
        reading.IsSuspicious = reading.RiskScore >= 70f;
        return reading;
    }

    public List<ProcessReading> AnalyzeAll(List<ProcessReading> readings)
    {
        return readings.Select(Analyze).ToList();
    }
}
