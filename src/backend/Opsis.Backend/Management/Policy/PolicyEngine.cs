using System.Collections.Concurrent;
using System.Diagnostics;
using Opsis.Backend.Analysis;
using Opsis.Backend.Models;
using Opsis.Backend.Services;

namespace Opsis.Backend.Management.Policy;

public class PolicyEngine : IPolicyEngine
{
    private readonly ILogger<PolicyEngine> _logger;
    private readonly IProcessManager _processManager;
    private readonly ProcessAnalyzer _processAnalyzer;
    private readonly ProcessCache _processCache;
    private readonly ArgusFeed _feed;
    private readonly ArgusMetrics _metrics;

    private const int HOLD = 3;     // ticks to hold a rung before escalating - lets it take effect
    private const int COOLDOWN = 3; // consecutive clean ticks before stepping one rung back down

    // Hard floor: processes Argus must NEVER touch - suspending session-critical Windows
    // processes (or the ones Opsis itself depends on) freezes the desktop or crashes the
    // backend. (Names as reported by the collector - no .exe extension.)
    private static readonly HashSet<string> NeverTouch = new(StringComparer.OrdinalIgnoreCase)
    {
        // core OS / session
        "System", "Idle", "Registry", "Memory Compression", "smss", "csrss", "wininit",
        "winlogon", "services", "lsass", "lsaiso", "svchost", "dwm", "fontdrvhost", "sihost",
        "explorer", "taskhostw", "ctfmon", "conhost", "dllhost", "rundll32",
        // infrastructure Opsis leans on - suspending these hangs the collector or audio stack
        "wmiprvse", "runtimebroker", "audiodg", "spoolsv", "searchhost", "searchindexer",
        "wudfhost", "csrss", "dashost",
        // dev hosts running Opsis itself (backend under `dotnet run`, the python scorer)
        "dotnet", "python", "python3", "node", "opsis.backend",
    };

    // The backend's own process - protected by PID so it holds no matter what the host is
    // named ("dotnet" in dev, "Opsis.Backend" when published). This is the real self-suspend guard.
    private static readonly int SelfPid = Process.GetCurrentProcess().Id;

    private enum Level { None, BelowNormal, Idle, Suspended }
    // Concurrent: Evaluate writes on the tick thread, but denial rollbacks arrive minutes later
    // on a thread-pool thread when the user answers the popup.
    private readonly ConcurrentDictionary<int, (Level level, int badTicks, int cleanTicks)> _state = new();

    public PolicyEngine(ILogger<PolicyEngine> logger, IProcessManager processManager, ProcessAnalyzer processAnalyzer, ProcessCache processCache, ArgusFeed feed, ArgusMetrics metrics)
    {
        _logger = logger;
        _processManager = processManager;
        _processAnalyzer = processAnalyzer;
        _processCache = processCache;
        _feed = feed;
        _metrics = metrics;
    }

    public void Evaluate(List<ProcessDiagnosis> diagnosis)
    {
        // Build lookups for this tick from the last collector snapshot: risk (one Analyze() per
        // process) and current RAM footprint (for the RAM-reclaimed metric on suspend).
        var snapshot = _processCache.Get();
        var riskById = snapshot.Select(_processAnalyzer.Analyze).ToDictionary(r => r.Pid);
        var ramById  = snapshot.ToDictionary(p => p.Pid, p => (double)p.RamUsage);

        var live = new HashSet<int>();

        foreach (var d in diagnosis)
        {
            live.Add(d.Pid);

            if (d.Pid == SelfPid ||
                NeverTouch.Contains(d.Name) ||
                d.Name.StartsWith("opsis", StringComparison.OrdinalIgnoreCase))
                continue;   // hard floor - diagnose-only, never act

            var (level, badTicks, cleanTicks) = _state.GetValueOrDefault(d.Pid, (Level.None, 0, 0));

            if (!d.Anomaly)
            {
                if (level == Level.None) continue;     // never touched - nothing to unwind

                // Recovery: one rung per COOLDOWN clean ticks, never straight back to full
                // speed - a still-sick process released instantly just yo-yos (suspend ->
                // full speed -> bad again -> suspend).
                if (++cleanTicks >= COOLDOWN)
                {
                    level--; cleanTicks = 0;
                    StepDown(d.Pid, level);
                }

                if (level == Level.None) _state.TryRemove(d.Pid, out _);
                else _state[d.Pid] = (level, 0, cleanTicks);
                continue;
            }

            // Fall back to a zeroed reading if the process left the cache mid-tick.
            riskById.TryGetValue(d.Pid, out var risk);
            var riskScore    = risk?.RiskScore    ?? 0f;
            var ramMb        = ramById.GetValueOrDefault(d.Pid);

            // Kill bar: 90+, not IsSuspicious (70+) - unsigned Electron apps in AppData\Roaming
            // legitimately reach ~70; 90 needs nearly every static indicator at once.
            if (riskScore >= 90 && d.Sustained && d.Reactive)
            {
                _logger.LogInformation("Argus has detected a risky and reactive process: {pid}. Waiting for user kill confirmation", d.Pid);
                
                _logger.LogInformation("Argus killing process: {pid}", d.Pid);
                _feed.Push($"Flagged {d.Name} as high risk", "misbehaving + suspicious - kill awaits your approval", "flag");
                _ = _processManager.AIautomation("killProcess", d.Pid, ProcessPriorityClass.Normal,
                    $"{d.Name}: high-risk and misbehaving - kill requires your approval");
                _state.TryRemove(d.Pid, out _);
                continue;                          // dead - don't also apply priority rungs to it
            }

            // TODO floor: skip user-ranked apps entirely (never suspend/kill them).

            // RAM leak: priority only throttles CPU scheduling - a leaking process allocates
            // just as fast at Idle. Suspend is the only rung that stops it, so skip the ladder.
            if (d.Driver == "ram" && d.Sustained && level < Level.Suspended)
            {
                var previous = level;
                level = Level.Suspended; badTicks = 0;
                Apply(d, level, previous, ramMb);
            }
            else if (level == Level.None)
            {
                level = Level.BelowNormal; badTicks = 0;
                Apply(d, level, Level.None, ramMb);
            }
            else if (badTicks >= HOLD && level < Level.Suspended)
            {
                level++; badTicks = 0;
                Apply(d, level, level - 1, ramMb);
            }
            else badTicks++;

            _state[d.Pid] = (level, badTicks, 0);
        }

        foreach (var pid in _state.Keys.Where(p => !live.Contains(p)).ToList())
            _state.TryRemove(pid, out _);          // forget exited processes
    }

    // User turned Argus off: undo everything still held. Raw methods on purpose - handing the
    // user back control must not itself ask for confirmation popups.
    public void ReleaseAll()
    {
        var held = _state.Keys.ToList();
        foreach (var pid in held)
        {
            if (!_state.TryRemove(pid, out var s)) continue;
            if (s.level == Level.Suspended)
                _processManager.resumeProcessById(pid);
            _processManager.restorePriorityProcessById(pid);
            _logger.LogInformation("ArgusAI released {Pid} (was {Level})", pid, s.level);
        }

        if (held.Count > 0)
            _feed.Push("Argus turned off", $"released {held.Count} restricted process(es)", "recovery");
    }

    // Human-readable "why" built from the ML diagnosis - shown in the popup and activity feed,
    // phrased the way Argus reports (detected -> containing).
    private static string What(ProcessDiagnosis d) => d.Driver == "ram"
        ? (d.Predicted ? "memory climbing steadily - leak pattern forming"
                       : "memory far beyond this app's usual range")
        : (d.Predicted ? "CPU ramping steadily - spike building"
                       : "CPU far beyond this app's usual pattern");

    private static string Reason(ProcessDiagnosis d, Level level)
    {
        var action = level switch
        {
            Level.BelowNormal => "lowering priority",
            Level.Idle        => "throttling further",
            Level.Suspended   => "freezing it to stop the damage",
            _                 => "watching",
        };

        return $"{d.Name}: {What(d)} - {action}";
    }

    // Fire-and-forget from the tick loop's view (never waits on a human click), but the task's
    // result is tracked: if the user denies the popup, the ladder level is rolled back so the
    // state matches what actually happened to the process.
    private void Apply(ProcessDiagnosis d, Level level, Level previous, double ramMb)
    {
        var reason = Reason(d, level);
        var action = level switch
        {
            Level.BelowNormal => _processManager.AIautomation("setPriorityProcess", d.Pid, ProcessPriorityClass.BelowNormal, reason),
            Level.Idle        => _processManager.AIautomation("setPriorityProcess", d.Pid, ProcessPriorityClass.Idle, reason),
            _                 => _processManager.AIautomation("suspendProcess", d.Pid, ProcessPriorityClass.Normal, reason),
        };
        _ = RollbackIfDeniedAsync(action, d.Pid, level, previous);

        // Impact metrics: RAM counts only on the transition INTO Suspended (freezing the app);
        // a spike is "caught" once, when the first rung lands on a still-clean-looking process.
        var ramFreed = level == Level.Suspended && previous != Level.Suspended ? ramMb : 0;
        _metrics.RecordAction(d.Predicted, ramFreed, previous == Level.None);

        var title = level switch
        {
            Level.BelowNormal => $"Lowered {d.Name}'s priority",
            Level.Idle        => $"Throttled {d.Name} to idle",
            _                 => $"Suspended {d.Name}",
        };
        _feed.Push(title, What(d), "action");

        _logger.LogInformation("ArgusAI escalated {Pid} to {Level}: {Reason}", d.Pid, level, reason);
    }

    // Recovery has no diagnosis to quote (the process is clean again), so the text is static.
    private void StepDown(int pid, Level to)
    {
        Task<bool> action;
        if (to == Level.Idle)   // was Suspended: wake it, but keep it on the lowest priority
        {
            action = _processManager.AIautomation("resumeProcess", pid, ProcessPriorityClass.Normal,
                "behaving again - resuming at low priority");
            _ = _processManager.AIautomation("setPriorityProcess", pid, ProcessPriorityClass.Idle,
                "behaving again - resuming at low priority");
        }
        else if (to == Level.BelowNormal)
            action = _processManager.AIautomation("setPriorityProcess", pid, ProcessPriorityClass.BelowNormal,
                "still stable - easing priority back up");
        else                    // fully recovered - hand back the priority it had before Argus touched it
            action = _processManager.AIautomation("restorePriorityProcess", pid, ProcessPriorityClass.Normal,
                "fully recovered - restoring original priority");

        _ = RollbackIfDeniedAsync(action, pid, to, to + 1);  // denied recovery -> still at the higher rung

        _feed.Push(to == Level.None ? $"Process {pid} fully recovered" : $"Easing restrictions on process {pid}",
            to == Level.None ? "original priority restored" : $"stable again - stepped down to {to}", "recovery");

        _logger.LogInformation("ArgusAI stepped {Pid} down to {Level}", pid, to);
    }

    // Runs whenever the popup is answered (or expires). Only rolls back if the ladder is still
    // at the level this attempt set - if the process exited or moved on since, leave it alone.
    private async Task RollbackIfDeniedAsync(Task<bool> action, int pid, Level attempted, Level revertTo)
    {
        if (await action) return;
        if (_state.TryGetValue(pid, out var s) && s.level == attempted)
        {
            _state[pid] = (revertTo, 0, 0);
            _feed.Push($"You denied the action on process {pid}", $"rolled back to {revertTo}", "denied");
            _logger.LogInformation("ArgusAI {Pid}: action denied - level rolled back to {Level}", pid, revertTo);
        }
    }
}
