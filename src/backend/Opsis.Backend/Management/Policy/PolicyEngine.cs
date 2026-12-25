using System.Collections.Concurrent;
using System.Diagnostics;
using Microsoft.AspNetCore.SignalR;
using Opsis.Backend.Analysis;
using Opsis.Backend.Models;
using Opsis.Backend.Native;
using Opsis.Backend.Services;
using Opsis.Backend.TransportServices;

namespace Opsis.Backend.Management.Policy;

public class PolicyEngine : IPolicyEngine
{
    private readonly ILogger<PolicyEngine> _logger;
    private readonly IProcessManager _processManager;
    private readonly ProcessAnalyzer _processAnalyzer;
    private readonly ProcessCache _processCache;
    private readonly ArgusFeed _feed;
    private readonly ArgusMetrics _metrics;
    private readonly ArgusActionHistory _actionHistory;
    private readonly MonitoringState _monitoring;   // user's live Priorities/Exclusions config
    private readonly IHubContext<TelemetryHub> _hub;

    private const int HOLD = 3;     // ticks to hold a rung before escalating - lets it take effect
    private const int COOLDOWN = 3; // consecutive clean ticks before stepping one rung back down
    // Tunable static-risk CPU-hog gate. CPU is % of total capacity, so this catches multi-core
    // hogs but not one pegged core on a many-core machine; that tradeoff is acceptable for v1.
    private const double HogCpuThreshold = 50.0;
    // Once throttled, require a clear drop below this lower threshold before recovery starts.
    private const double HogRecoverCpuThreshold = 40.0;
    private const int HogSustainTicks = 5;
    private const int HogRecoverTicks = 3;
    // 70 == IsSuspicious. Unsigned Electron apps in AppData commonly score ~60-68 and are spared;
    // raise this toward 80 if real-world false positives appear.
    private const int HogRiskFloor = 70;
    private const int KillReRequestCooldownSeconds = 10; // tunable post-approval unwind window
    private static readonly TimeSpan NewAppGraceWindow = TimeSpan.FromMinutes(2);
    private static readonly TimeSpan RecentUseWindow = TimeSpan.FromMinutes(10);

    // Hard floor: processes Argus must NEVER touch - suspending session-critical Windows
    // processes (or the ones Opsis itself depends on) freezes the desktop or crashes the
    // backend. (Names as reported by the collector - no .exe extension.)
    private static readonly HashSet<string> NeverTouch = new(StringComparer.OrdinalIgnoreCase)
    {
        // core OS / session
        "System", "Idle", "Registry", "Memory Compression", "smss", "csrss", "wininit",
        "winlogon", "services", "lsass", "lsaiso", "svchost", "dwm", "fontdrvhost", "sihost",
        "explorer", "taskhostw", "ctfmon", "conhost", "dllhost", "rundll32",
        "ShellExperienceHost",
        // infrastructure Opsis leans on - suspending these hangs the collector or audio stack
        "wmiprvse", "runtimebroker", "audiodg", "spoolsv", "searchhost", "searchindexer",
        "wudfhost", "csrss", "dashost",
        // dev hosts running Opsis itself (backend under `dotnet run`, the python scorer)
        "dotnet", "node", "opsis.backend",
    };

    // The backend's own process - protected by PID so it holds no matter what the host is
    // named ("dotnet" in dev, "Opsis.Backend" when published). This is the real self-suspend guard.
    private static readonly int SelfPid = Process.GetCurrentProcess().Id;

    private enum Level { None, BelowNormal, Idle, Suspended }
    // Concurrent: Evaluate writes on the tick thread, but denial rollbacks arrive minutes later
    // on a thread-pool thread when the user answers the popup.
    private readonly ConcurrentDictionary<int, (Level level, int badTicks, int cleanTicks)> _state = new();
    // Independent from the ML ladder: only non-anomalous, high-risk sustained CPU hogs live here.
    private readonly ConcurrentDictionary<int, (int streak, Level level, int cleanTicks)> _hogState = new();
    private readonly ConcurrentDictionary<int, byte> _hogPending = new();
    private sealed record CpuIntervention(string ProcessName, string ActionType,
        double ExpectedCpu, DateTime LastSampleAt, double CpuSecondsSaved);
    private readonly ConcurrentDictionary<int, CpuIntervention> _cpuInterventions = new();

    private sealed record SuspensionWatch(
        string ProcessName,
        string ProcessPath,
        DateTime RequestedAt,
        DateTime? SuspendedAt,
        bool Notified);
    private readonly ConcurrentDictionary<int, SuspensionWatch> _suspensionWatches = new();
    private static readonly TimeSpan SuspensionConfirmationTimeout = TimeSpan.FromSeconds(15);

    // Idle suspension is deliberately independent from the anomaly ladder and its accounting.
    private sealed record IdleSuspension(string AppKey, string ProcessName, string ProcessPath);
    private readonly ConcurrentDictionary<int, IdleSuspension> _idleSuspended = new();
    private readonly ConcurrentDictionary<int, byte> _idleSuspendPending = new();
    private readonly ConcurrentDictionary<string, DateTime> _lastForegroundByApp = new();
    private readonly ConcurrentDictionary<string, DateTime> _firstSeenByApp = new();
    private readonly ConcurrentDictionary<string, byte> _foregroundApps = new();
    private readonly ConcurrentDictionary<int, byte> _suspendShieldNotified = new();

    // PIDs we've boosted for user-ranked apps -> the class we applied. Tracked so we can restore
    // the original priority when the app is un-ranked, exits, or Argus is turned off, and re-tier
    // it when the user reorders the ranks.
    private readonly ConcurrentDictionary<int, ProcessPriorityClass> _boosted = new();

    // Focus demotions: healthy non-priority apps eased to BelowNormal while the user has
    // priorities set, so the ranked apps have room. Tracked for restore on release.
    private readonly ConcurrentDictionary<int, byte> _demoted = new();
    // High-risk PIDs already reported while kill permission is off. Concurrent because ReleaseAll
    // can run from the SignalR thread while the scoring tick is evaluating policy.
    private readonly ConcurrentDictionary<int, byte> _killBlockedNotified = new();
    private readonly ConcurrentDictionary<int, DateTime> _killRequestedAt = new();
    private static readonly TimeSpan ForgiveWindow = TimeSpan.FromMinutes(3);
    private readonly ConcurrentDictionary<int, DateTime> _forgiven = new();
    private string _lastManagedSignature = "";
    private bool _focusWasOn;   // last tick's "priorities set" state - drives the one-shot feed item

    public PolicyEngine(ILogger<PolicyEngine> logger, IProcessManager processManager, ProcessAnalyzer processAnalyzer, ProcessCache processCache, ArgusFeed feed, ArgusMetrics metrics, ArgusActionHistory actionHistory, MonitoringState monitoring, IHubContext<TelemetryHub> hub)
    {
        _logger = logger;
        _processManager = processManager;
        _processAnalyzer = processAnalyzer;
        _processCache = processCache;
        _feed = feed;
        _metrics = metrics;
        _actionHistory = actionHistory;
        _monitoring = monitoring;
        _hub = hub;
    }

    public void Evaluate(List<ProcessDiagnosis> diagnosis)
    {
        // Defense in depth: callers must never be able to apply a stale diagnosis after Argus
        // was disabled, even if their own pre-flight check raced with the settings update.
        if (!_monitoring.ArgusEnabled) return;

        // Build lookups for this tick from the last collector snapshot: risk (one Analyze() per
        // process) and current RAM footprint (for the RAM-reclaimed metric on suspend).
        var snapshot = _processCache.Get();
        ReconcileSuspensionWatches(snapshot);
        var now = DateTime.UtcNow;
        var snapshotByPid = snapshot.ToDictionary(p => p.Pid);
        var appNameByPid = snapshot.ToDictionary(p => p.Pid, p => p.AppName);
        var liveAppKeys = new HashSet<string>(
            snapshot.Select(p => NormalizeAppName(p.Name)).Where(name => name.Length > 0));
        foreach (var appKey in liveAppKeys)
        {
            _lastForegroundByApp.TryAdd(appKey, now);
            _firstSeenByApp.TryAdd(appKey, now);
        }

        string? foregroundAppKey = null;
        var foregroundWindow = NativeMethods.GetForegroundWindow();
        if (foregroundWindow != IntPtr.Zero)
        {
            NativeMethods.GetWindowThreadProcessId(foregroundWindow, out var foregroundPid);
            if (foregroundPid <= int.MaxValue &&
                snapshotByPid.TryGetValue((int)foregroundPid, out var foregroundProcess))
            {
                foregroundAppKey = NormalizeAppName(foregroundProcess.Name);
                if (foregroundAppKey.Length > 0)
                {
                    _foregroundApps[foregroundAppKey] = 0;
                    _lastForegroundByApp[foregroundAppKey] = now;
                }
            }
        }

        var riskById = snapshot.Select(_processAnalyzer.Analyze).ToDictionary(r => r.Pid);
        var ramById  = snapshot.ToDictionary(p => p.Pid, p => (double)p.RamUsage);
        var cpuById  = snapshot.ToDictionary(p => p.Pid, p => (double)p.CpuUsage);
        UpdateCpuSavings(cpuById);

        // Snapshot the user's config once per tick (volatile ref reads are cheap + consistent).
        var excluded    = _monitoring.Exclusions;
        var prioritized = _monitoring.Priorities;   // ordered: index 0 = rank 1
        var idleRuleEnabled = _monitoring.InactiveSuspendMinutes > 0 && prioritized.Count == 0;

        // A focus return, a newly active priority/mode, or process exit releases idle-only holds.
        foreach (var (pid, idle) in _idleSuspended)
        {
            snapshotByPid.TryGetValue(pid, out var idleProcess);
            var idleAppName = idleProcess?.AppName ?? string.Empty;
            if (idleRuleEnabled &&
                idleProcess is not null &&
                idle.AppKey != foregroundAppKey &&
                !MatchesAny(excluded, idle.ProcessName, idleAppName) &&
                FindPriorityRank(prioritized, idle.ProcessName, idleAppName) < 0)
                continue;
            if (!_idleSuspended.TryRemove(pid, out _)) continue;
            _processManager.resumeProcessById(pid);
            _suspensionWatches.TryRemove(pid, out _);
        }

        var focusOn    = prioritized.Count > 0;   // full ladder engaged: others make room for the ranked apps
        var live       = new HashSet<int>();
        var boostedNow = new HashSet<int>();   // ranked + live this tick - drives boost reconciliation
        var demotedNow = new HashSet<int>();   // focus-demoted + live this tick - same reconciliation idea

        foreach (var d in diagnosis)
        {
            live.Add(d.Pid);

            // An anomaly is exclusively owned by the existing ladder. Hand off any convenience
            // idle hold before the untouched anomaly policy evaluates this process.
            if (d.Anomaly && _idleSuspended.TryRemove(d.Pid, out _))
            {
                _processManager.resumeProcessById(d.Pid);
                _suspensionWatches.TryRemove(d.Pid, out _);
            }

            if (IsStructurallyProtected(d.Pid, d.Name, snapshotByPid) ||
                IsNeverTouch(d.Name))
            {
                ReleaseHog(d.Pid);
                continue;   // hard floor - diagnose-only, never act
            }

            // User exclusions: runtime NeverTouch - diagnose only, never act.
            var appName = appNameByPid.GetValueOrDefault(d.Pid) ?? string.Empty;
            if (MatchesAny(excluded, d.Name, appName))
            {
                ReleaseHog(d.Pid);
                continue;
            }

            // A manual Restore/Resume temporarily hands this PID back to the user. This applies
            // to configured boosts, focus reductions and anomaly-ladder restrictions alike.
            if (_forgiven.TryGetValue(d.Pid, out var forgivenAt) &&
                DateTime.UtcNow - forgivenAt < ForgiveWindow)
            {
                ReleaseHog(d.Pid);
                continue;
            }

            // User priorities: protected floor (never throttled/suspended/killed) AND boosted by
            // rank so the apps the user cares about win contention - rank 1 hardest.
            var rank = FindPriorityRank(prioritized, d.Name, appName);
            if (rank >= 0)
            {
                ReleaseHog(d.Pid);
                boostedNow.Add(d.Pid);
                // Hand-off from the ladder: if Argus had it suspended, wake it - a protected app
                // must never stay frozen. Then drop the ladder state; it's boost-managed now.
                if (_state.TryRemove(d.Pid, out var prev) && prev.level == Level.Suspended)
                {
                    _processManager.resumeProcessById(d.Pid);
                    _suspensionWatches.TryRemove(d.Pid, out _);
                }
                EnsureBoosted(d.Pid, d.Name, rank);
                continue;
            }

            var appKey = NormalizeAppName(d.Name);
            if (idleRuleEnabled &&
                !d.Anomaly &&
                !_state.ContainsKey(d.Pid) &&
                !_idleSuspended.ContainsKey(d.Pid) &&
                _foregroundApps.ContainsKey(appKey) &&
                _lastForegroundByApp.TryGetValue(appKey, out var lastForeground) &&
                now - lastForeground >= TimeSpan.FromMinutes(_monitoring.InactiveSuspendMinutes) &&
                _idleSuspendPending.TryAdd(d.Pid, 0))
            {
                var reason = $"{d.Name}: unused for {_monitoring.InactiveSuspendMinutes} minutes - suspending";
                var action = _processManager.AIautomation(
                    "suspendProcess", d.Pid, ProcessPriorityClass.Normal, reason);
                _ = CompleteIdleSuspendAsync(action, d.Pid, d.Name, appKey);
                continue;
            }

            var (level, badTicks, cleanTicks) = _state.GetValueOrDefault(d.Pid, (Level.None, 0, 0));

            if (!d.Anomaly)
            {
                _suspendShieldNotified.TryRemove(d.Pid, out _);

                // A PID already owned by the anomaly ladder is never double-handled. Otherwise,
                // give the additive untrusted-CPU-hog rule first refusal before focus demotion.
                if (!_state.ContainsKey(d.Pid) && HandleCpuHog(
                        d, appKey, foregroundAppKey, now,
                        riskById.GetValueOrDefault(d.Pid)?.RiskScore ?? 0f,
                        cpuById.GetValueOrDefault(d.Pid)))
                    continue;

                if (level == Level.None)
                {
                    // Full ladder: while priorities are set, healthy non-priority apps step down
                    // to BelowNormal so the ranked apps win every tier (1 > 2 > 3 > rest).
                    if (focusOn)
                    {
                        demotedNow.Add(d.Pid);
                        EnsureDemoted(d.Pid);
                    }
                    continue;
                }

                // Recovery: one rung per COOLDOWN clean ticks, never straight back to full
                // speed - a still-sick process released instantly just yo-yos (suspend ->
                // full speed -> bad again -> suspend).
                if (++cleanTicks >= COOLDOWN)
                {
                    level--; cleanTicks = 0;
                    StepDown(d.Pid, d.Name, level);
                }

                if (level == Level.None) _state.TryRemove(d.Pid, out _);
                else _state[d.Pid] = (level, 0, cleanTicks);
                continue;
            }

            // Anomalous: the ladder takes over from any focus demotion. No restore needed - the
            // ladder starts at BelowNormal or lower, and the true original priority survives in
            // ProcessManager's saved map (TryAdd keeps the first save) until full recovery.
            _hogState.TryRemove(d.Pid, out _);
            _hogPending.TryRemove(d.Pid, out _);
            _demoted.TryRemove(d.Pid, out _);

            // Fall back to a zeroed reading if the process left the cache mid-tick.
            riskById.TryGetValue(d.Pid, out var risk);
            var riskScore    = risk?.RiskScore    ?? 0f;
            var ramMb        = ramById.GetValueOrDefault(d.Pid);

            // Kill bar: 90+, not IsSuspicious (70+) - unsigned Electron apps in AppData\Roaming
            // legitimately reach ~70; 90 needs nearly every static indicator at once.
            if (riskScore >= 90 && d.Sustained && d.Reactive)
            {
                if (_monitoring.ArgusKillAllowed)
                {
                    if (!_killRequestedAt.TryGetValue(d.Pid, out var lastKill) ||
                        now - lastKill >= TimeSpan.FromSeconds(KillReRequestCooldownSeconds))
                    {
                        _killRequestedAt[d.Pid] = now;
                        _logger.LogInformation("Argus requesting permission to kill process: {pid}", d.Pid);
                        _feed.Push($"Flagged {d.Name} as high risk",
                            "misbehaving + suspicious - kill awaits your approval", "flag");
                        var kill = _processManager.AIautomation("killProcess", d.Pid,
                            ProcessPriorityClass.Normal,
                            $"{d.Name}: high-risk and misbehaving - kill requires your approval");
                        _ = RecordIfConfirmedAsync(
                            kill, d.Pid, d.Name, ArgusActionTypes.Killed, d.Predicted);
                    }
                    _state.TryRemove(d.Pid, out _);
                    continue;                      // kill decision pending - don't stack ladder actions
                }

                if (_killBlockedNotified.TryAdd(d.Pid, 0))
                    _feed.Push($"Flagged {d.Name} as high risk",
                        "kill is disabled in Settings - restraining instead", "flag");
                // Kill permission is off: fall through so the normal ladder/RAM suspension path
                // still contains the process instead of leaving it entirely untouched.
            }

            // Policy ceiling only: detection and ladder counters keep advancing while a new or
            // recently foreground app is protected. A future system-memory emergency override
            // can bypass this shield here without changing scorer output or ladder state.
            var suspendCeiling = SuspendShielded(appKey, now) ? Level.Idle : Level.Suspended;
            if (d.Driver == "ram" && d.Sustained && suspendCeiling == Level.Idle &&
                _suspendShieldNotified.TryAdd(d.Pid, 0))
                _feed.Push($"Holding {d.Name} at low priority",
                    "new/recently in use - not freezing yet", "action", d.Name);

            // RAM leak: jump to the currently permitted ceiling. During the shield that means
            // throttling to Idle; once it expires, a still-sustained leak suspends next tick.
            if (d.Driver == "ram" && d.Sustained && level < suspendCeiling)
            {
                var previous = level;
                level = suspendCeiling; badTicks = 0;
                Apply(d, level, previous, ramMb, cpuById.GetValueOrDefault(d.Pid));
            }
            else if (level == Level.None)
            {
                level = Level.BelowNormal; badTicks = 0;
                Apply(d, level, Level.None, ramMb, cpuById.GetValueOrDefault(d.Pid));
            }
            else if (badTicks >= HOLD && level < suspendCeiling)
            {
                level++; badTicks = 0;
                Apply(d, level, level - 1, ramMb, cpuById.GetValueOrDefault(d.Pid));
            }
            else badTicks++;

            _state[d.Pid] = (level, badTicks, 0);
        }

        foreach (var pid in _state.Keys.Where(p => !live.Contains(p)).ToList())
        {
            _state.TryRemove(pid, out _);          // forget exited processes
            _suspensionWatches.TryRemove(pid, out _);
            _killBlockedNotified.TryRemove(pid, out _);
            _suspendShieldNotified.TryRemove(pid, out _);
            FlushCpuSavings(pid);
        }
        foreach (var pid in _hogState.Keys.Where(p => !live.Contains(p)).ToList())
        {
            _hogState.TryRemove(pid, out _);
            _hogPending.TryRemove(pid, out _);
            FlushCpuSavings(pid);
        }
        foreach (var pid in _killRequestedAt.Keys.Where(p => !live.Contains(p)).ToList())
            _killRequestedAt.TryRemove(pid, out _);
        foreach (var (pid, forgivenAt) in _forgiven)
            if (!live.Contains(pid) || now - forgivenAt >= ForgiveWindow)
                _forgiven.TryRemove(pid, out _);
        foreach (var appKey in _lastForegroundByApp.Keys.Where(name => !liveAppKeys.Contains(name)).ToList())
        {
            _lastForegroundByApp.TryRemove(appKey, out _);
            _firstSeenByApp.TryRemove(appKey, out _);
            _foregroundApps.TryRemove(appKey, out _);
        }

        // Release boosts that no longer apply: the app was un-ranked, exited, or dropped out of
        // this tick. Restores the priority it had before we raised it.
        foreach (var pid in _boosted.Keys.Where(p => !boostedNow.Contains(p)).ToList())
            Unboost(pid);

        // Release focus demotions that no longer apply: priorities cleared, the app got
        // ranked/excluded, entered the ladder, or exited.
        foreach (var pid in _demoted.Keys.Where(p => !demotedNow.Contains(p)).ToList())
            Undemote(pid);

        // One feed item per focus transition - not one per demoted process (hundreds).
        if (focusOn != _focusWasOn)
        {
            _focusWasOn = focusOn;
            _feed.Push(focusOn ? "Focus engaged" : "Focus released",
                focusOn ? "background apps eased below your priorities"
                        : "background apps back to normal priority",
                focusOn ? "action" : "recovery");
            _logger.LogInformation("ArgusAI focus {State}: {Count} background process(es) affected",
                focusOn ? "engaged" : "released", focusOn ? demotedNow.Count : 0);
        }

        _ = BroadcastManagedIfChangedAsync();
    }

    public async Task<IReadOnlyList<ArgusManagedProcess>> SnapshotManagedAsync()
    {
        var names = _processCache.Get().ToDictionary(process => process.Pid, process => process.Name);
        var managed = new Dictionary<int, ArgusManagedProcess>();

        foreach (var pid in _boosted.Keys)
            managed[pid] = new ArgusManagedProcess(pid, names.GetValueOrDefault(pid, "?"), "Boosted");
        foreach (var pid in _demoted.Keys)
            managed[pid] = new ArgusManagedProcess(pid, names.GetValueOrDefault(pid, "?"), "Reduced");
        foreach (var (pid, state) in _state)
            managed[pid] = new ArgusManagedProcess(
                pid,
                names.GetValueOrDefault(pid, "?"),
                state.level == Level.Suspended ? "Suspended" : "Reduced");
        foreach (var (pid, hog) in _hogState)
            if (hog.level != Level.None)
                managed[pid] = new ArgusManagedProcess(pid, names.GetValueOrDefault(pid, "?"), "Reduced");
        foreach (var (pid, idle) in _idleSuspended)
            managed[pid] = new ArgusManagedProcess(pid, idle.ProcessName, "Suspended");

        var result = managed.Values
            .OrderBy(item => item.Status)
            .ThenBy(item => item.Name)
            .ToList();
        foreach (var killed in await _actionHistory.KilledTodayAsync())
            result.Add(new ArgusManagedProcess(null, killed.ProcessName, "Killed", killed.Count));
        return result;
    }

    public async Task ReleaseAndForgiveAsync(int pid)
    {
        _forgiven[pid] = DateTime.UtcNow;
        var name = _processCache.Get().FirstOrDefault(process => process.Pid == pid)?.Name ?? $"PID {pid}";
        var released = false;

        if (_state.TryRemove(pid, out var state))
        {
            if (state.level == Level.Suspended)
                _processManager.resumeProcessById(pid);
            _processManager.restorePriorityProcessById(pid);
            FlushCpuSavings(pid);
            _suspensionWatches.TryRemove(pid, out _);
            released = true;
        }
        if (_hogState.TryRemove(pid, out var hog))
        {
            if (hog.level != Level.None)
            {
                _processManager.restorePriorityProcessById(pid);
                FlushCpuSavings(pid);
                released = true;
            }
        }
        if (_boosted.TryRemove(pid, out _))
        {
            _processManager.restorePriorityProcessById(pid);
            released = true;
        }
        if (_demoted.TryRemove(pid, out _))
        {
            _processManager.restorePriorityProcessById(pid);
            released = true;
        }
        if (_idleSuspended.TryRemove(pid, out _))
        {
            _processManager.resumeProcessById(pid);
            _suspensionWatches.TryRemove(pid, out _);
            released = true;
        }
        _idleSuspendPending.TryRemove(pid, out _);
        _suspendShieldNotified.TryRemove(pid, out _);

        if (released)
            _feed.Push($"Released {name}", "restored at your request for 3 minutes", "recovery", name);
        await BroadcastManagedIfChangedAsync();
    }

    private async Task BroadcastManagedIfChangedAsync()
    {
        var snapshot = await SnapshotManagedAsync();
        var signature = string.Join("|", snapshot.Select(item =>
            $"{item.Pid?.ToString() ?? "-"}:{item.Name}:{item.Status}:{item.Count}"));
        if (signature == _lastManagedSignature) return;
        _lastManagedSignature = signature;
        await _hub.Clients.All.SendAsync("ArgusManagedProcesses", snapshot);
    }

    // The full ladder: rank 1 -> High, rank 2 -> AboveNormal, rank 3 -> Normal, and (while any
    // priorities are set) everything else -> BelowNormal, so the effective order is strictly
    // 1 > 2 > 3 > rest. RealTime is off-limits - it can starve input/disk and freeze the box.
    private static ProcessPriorityClass BoostFor(int rank) => rank switch
    {
        0 => ProcessPriorityClass.High,
        1 => ProcessPriorityClass.AboveNormal,
        _ => ProcessPriorityClass.Normal,
    };

    // Pin a user-ranked process to its rank's class. setPriorityProcessById saves the real
    // original on FIRST touch (TryAdd), so re-tiering after a reorder still hands the true original
    // back on Unboost. Raw (no popup): a user-set priority is the user's own call, not an AI action.
    private void EnsureBoosted(int pid, string name, int rank)
    {
        var target = BoostFor(rank);
        var existed = _boosted.TryGetValue(pid, out var applied);
        if (existed && applied == target) return;      // already at the right level
        _processManager.setPriorityProcessById(pid, target);
        _boosted[pid] = target;
        if (!existed)
            _feed.Push($"Prioritising {name}", $"your #{rank + 1} - pinned to {target}", "action");
        _logger.LogInformation("ArgusAI pinned {Pid} ({Name}) rank {Rank} -> {Class}", pid, name, rank + 1, target);
    }

    private void Unboost(int pid)
    {
        if (!_boosted.TryRemove(pid, out _)) return;
        _processManager.restorePriorityProcessById(pid);
        _logger.LogInformation("ArgusAI released boost on {Pid}", pid);
    }

    // Ease a healthy non-priority app to BelowNormal while focus is on, once per episode. Raw (no
    // popup): making room for the user's own ranked apps is their call, not an AI action. No feed
    // item here - hundreds run at once; the focus transition posts a single summary instead.
    private void EnsureDemoted(int pid)
    {
        if (!_demoted.TryAdd(pid, 0)) return;          // already demoted
        _processManager.setPriorityProcessById(pid, ProcessPriorityClass.BelowNormal);
    }

    private void Undemote(int pid)
    {
        if (!_demoted.TryRemove(pid, out _)) return;
        _processManager.restorePriorityProcessById(pid);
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
            FlushCpuSavings(pid);
            _logger.LogInformation("ArgusAI released {Pid} (was {Level})", pid, s.level);
        }

        var hogTracked = _hogState.Keys.ToList();
        var hogHeldCount = 0;
        foreach (var pid in hogTracked)
        {
            if (!_hogState.TryRemove(pid, out var hog)) continue;
            if (hog.level != Level.None)
            {
                _processManager.restorePriorityProcessById(pid);
                hogHeldCount++;
            }
            FlushCpuSavings(pid);
            _logger.LogInformation("ArgusAI released CPU-hog throttle on {Pid} (was {Level})", pid, hog.level);
        }
        _hogPending.Clear();

        // Boosts and focus demotions are Argus-applied too - drop them all so nothing stays
        // pinned or eased behind its back. Focus re-announces if Argus comes back on.
        foreach (var pid in _boosted.Keys.ToList())
            Unboost(pid);
        foreach (var pid in _demoted.Keys.ToList())
            Undemote(pid);
        var idleHeld = _idleSuspended.Keys.ToList();
        foreach (var pid in idleHeld)
            if (_idleSuspended.TryRemove(pid, out _))
                _processManager.resumeProcessById(pid);
        _idleSuspendPending.Clear();
        _suspendShieldNotified.Clear();
        foreach (var pid in _cpuInterventions.Keys.ToList())
            FlushCpuSavings(pid);
        _suspensionWatches.Clear();
        _killBlockedNotified.Clear();
        _killRequestedAt.Clear();
        _forgiven.Clear();
        _focusWasOn = false;

        if (held.Count + hogHeldCount + idleHeld.Count > 0)
            _feed.Push("Argus turned off",
                $"released {held.Count + hogHeldCount + idleHeld.Count} restricted process(es)", "recovery");
    }

    // Returns true while this rule owns the PID for the tick. It only handles diagnoses the ML
    // ladder has declined, and its ceiling is Idle: this path can never suspend or kill.
    private bool HandleCpuHog(ProcessDiagnosis d, string appKey, string? foregroundAppKey,
        DateTime now, float riskScore, double cpuUsage)
    {
        // Current/recent use protects the whole rule. New-app grace is intentionally checked
        // later and protects only the Idle rung, allowing the gentler BelowNormal step at once.
        var recentlyUsed = appKey == foregroundAppKey ||
            (_foregroundApps.ContainsKey(appKey) &&
             _lastForegroundByApp.TryGetValue(appKey, out var lastForeground) &&
             now - lastForeground < RecentUseWindow);
        if (recentlyUsed)
        {
            ReleaseHog(d.Pid);
            return false;
        }

        if (_hogPending.ContainsKey(d.Pid)) return true;

        var tracked = _hogState.TryGetValue(d.Pid, out var state);
        var cpuGate = tracked && state.level != Level.None
            ? HogRecoverCpuThreshold
            : HogCpuThreshold;
        var isHog = riskScore >= HogRiskFloor && cpuUsage > cpuGate;
        if (!isHog)
        {
            if (!tracked) return false;
            if (state.level == Level.None)
            {
                _hogState.TryRemove(d.Pid, out _);
                return false;
            }
            var cleanTicks = state.cleanTicks + 1;
            if (cleanTicks < HogRecoverTicks)
            {
                _hogState[d.Pid] = (0, state.level, cleanTicks);
                return true;
            }

            BeginHogRecovery(d.Pid, d.Name, state.level);
            return true;
        }

        var streak = state.streak + 1;
        var threshold = state.level == Level.None ? HogSustainTicks : HOLD;
        if (state.level == Level.Idle || streak < threshold)
        {
            _hogState[d.Pid] = (streak, state.level, 0);
            return true;
        }

        var next = state.level == Level.None ? Level.BelowNormal : Level.Idle;
        if (next == Level.Idle &&
            _firstSeenByApp.TryGetValue(appKey, out var firstSeen) &&
            now - firstSeen < NewAppGraceWindow)
        {
            _hogState[d.Pid] = (streak, state.level, 0);
            return true;
        }

        // If focus mode had already eased this PID, transfer ownership without restoring; the
        // ProcessManager keeps the true original priority from its first touch.
        _demoted.TryRemove(d.Pid, out _);
        _hogState[d.Pid] = (0, next, 0);
        _hogPending[d.Pid] = 0;
        var target = next == Level.BelowNormal
            ? ProcessPriorityClass.BelowNormal
            : ProcessPriorityClass.Idle;
        var reason = $"{d.Name}: untrusted process using {cpuUsage:F0}% CPU";
        var action = _processManager.AIautomation("setPriorityProcess", d.Pid, target, reason);
        _ = CompleteHogActionAsync(action, d.Pid, d.Name, next, state.level, cpuUsage);

        if (next == Level.BelowNormal)
            _feed.Push($"Throttling {d.Name}",
                $"untrusted process using {cpuUsage:F0}% CPU", "action", d.Name);
        _logger.LogInformation(
            "ArgusAI risk-gated CPU hog {Pid} ({Name}) -> {Level}; risk {Risk}, CPU {Cpu:F1}%",
            d.Pid, d.Name, next, riskScore, cpuUsage);
        return true;
    }

    private async Task CompleteHogActionAsync(Task<ActionOutcome> action, int pid,
        string processName, Level attempted, Level previous, double expectedCpu)
    {
        var outcome = await action;
        _hogPending.TryRemove(pid, out _);
        if (outcome == ActionOutcome.Executed)
        {
            // A guard may have released the PID while Safe Mode confirmation was open.
            if (!_hogState.TryGetValue(pid, out var current) || current.level != attempted)
            {
                _processManager.restorePriorityProcessById(pid);
                return;
            }

            if (attempted == Level.BelowNormal)
            {
                _metrics.RecordAction(false, 0, true);
                await _actionHistory.RecordAsync(
                    processName, ArgusActionTypes.PriorityReduced, false);
                _cpuInterventions.TryAdd(pid, new CpuIntervention(
                    processName, ArgusActionTypes.PriorityReduced,
                    expectedCpu, DateTime.UtcNow, 0));
            }
            await BroadcastManagedIfChangedAsync();
            return;
        }

        await _actionHistory.RecordDeniedAsync(
            processName, ArgusActionTypes.PriorityReduced, outcome);
        if (previous == Level.None)
            _hogState.TryRemove(pid, out _);
        else
            _hogState[pid] = (0, previous, 0);
    }

    private void BeginHogRecovery(int pid, string processName, Level previous)
    {
        if (!_hogPending.TryAdd(pid, 0)) return;
        var action = _processManager.AIautomation("restorePriorityProcess", pid,
            ProcessPriorityClass.Normal, "CPU stable again - restoring original priority");
        _ = CompleteHogRecoveryAsync(action, pid, processName, previous);
    }

    private async Task CompleteHogRecoveryAsync(Task<ActionOutcome> action, int pid,
        string processName, Level previous)
    {
        var outcome = await action;
        _hogPending.TryRemove(pid, out _);
        if (outcome == ActionOutcome.Executed)
        {
            _hogState.TryRemove(pid, out _);
            FlushCpuSavings(pid);
            _feed.Push($"{processName} recovered", "original priority restored",
                "recovery", processName);
            await BroadcastManagedIfChangedAsync();
            return;
        }

        if (_hogState.ContainsKey(pid))
            _hogState[pid] = (0, previous, 0);
    }

    // Guard/config changes release a hog restriction immediately. A pending Safe Mode approval
    // is corrected by CompleteHogActionAsync if it arrives after this ownership was removed.
    private void ReleaseHog(int pid)
    {
        if (!_hogState.TryRemove(pid, out var hog)) return;
        if (hog.level != Level.None)
            _processManager.restorePriorityProcessById(pid);
        FlushCpuSavings(pid);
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
    private void Apply(ProcessDiagnosis d, Level level, Level previous, double ramMb, double cpuUsage)
    {
        var reason = Reason(d, level);
        var action = level switch
        {
            Level.BelowNormal => _processManager.AIautomation("setPriorityProcess", d.Pid, ProcessPriorityClass.BelowNormal, reason),
            Level.Idle        => _processManager.AIautomation("setPriorityProcess", d.Pid, ProcessPriorityClass.Idle, reason),
            _                 => _processManager.AIautomation("suspendProcess", d.Pid, ProcessPriorityClass.Normal, reason),
        };
        var ramFreed = level == Level.Suspended && previous != Level.Suspended ? ramMb : 0;
        var actionType = level switch
        {
            Level.BelowNormal => ArgusActionTypes.PriorityReduced,
            Level.Idle => ArgusActionTypes.Throttled,
            _ => ArgusActionTypes.Suspended,
        };
        _ = CompleteActionAsync(action, d.Pid, level, previous, d.Name, actionType,
            d.Predicted, ramFreed, previous == Level.None, cpuUsage);

        var title = level switch
        {
            Level.BelowNormal => $"Lowered {d.Name}'s priority",
            Level.Idle        => $"Throttled {d.Name} to idle",
            _                 => $"Suspended {d.Name}",
        };
        _feed.Push(title, What(d), "action", d.Name);

        _logger.LogInformation("ArgusAI escalated {Pid} to {Level}: {Reason}", d.Pid, level, reason);
    }

    // Recovery has no diagnosis to quote (the process is clean again), so the text is static.
    private void StepDown(int pid, string processName, Level to)
    {
        Task<ActionOutcome> action;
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

        _ = CompleteRecoveryAsync(action, pid, to, to + 1);  // denied recovery -> still at the higher rung

        _feed.Push(to == Level.None ? $"Process {pid} fully recovered" : $"Easing restrictions on process {pid}",
            to == Level.None ? "original priority restored" : $"stable again - stepped down to {to}",
            "recovery", processName);

        _logger.LogInformation("ArgusAI stepped {Pid} down to {Level}", pid, to);
    }

    private async Task CompleteActionAsync(Task<ActionOutcome> action, int pid, Level attempted, Level revertTo,
        string processName, string actionType, bool predicted, double ramFreedMb, bool newIntervention,
        double expectedCpu)
    {
        var outcome = await action;
        if (outcome == ActionOutcome.Executed)
        {
            _metrics.RecordAction(predicted, ramFreedMb, newIntervention);
            await _actionHistory.RecordAsync(processName, actionType, predicted, ramFreedMb);
            _cpuInterventions.TryAdd(pid,
                new CpuIntervention(processName, actionType, expectedCpu, DateTime.UtcNow, 0));
            if (attempted == Level.Suspended)
            {
                var process = _processCache.Get().FirstOrDefault(p => p.Pid == pid);
                _suspensionWatches[pid] = new SuspensionWatch(
                    processName,
                    process?.Path ?? string.Empty,
                    DateTime.UtcNow,
                    null,
                    false);
            }
            return;
        }

        await _actionHistory.RecordDeniedAsync(processName, actionType, outcome);

        if (_state.TryGetValue(pid, out var s) && s.level == attempted)
        {
            _state[pid] = (revertTo, 0, 0);
            _feed.Push($"You denied the action on process {pid}", $"rolled back to {revertTo}", "denied");
            _logger.LogInformation("ArgusAI {Pid}: action denied - level rolled back to {Level}", pid, revertTo);
        }
    }

    // This completion path intentionally has no metrics or action-history writes: idle suspension
    // is a convenience rule, not a predicted/reactive anomaly intervention.
    private async Task CompleteIdleSuspendAsync(
        Task<ActionOutcome> action, int pid, string processName, string appKey)
    {
        try
        {
            if (await action != ActionOutcome.Executed) return;

            var process = _processCache.Get().FirstOrDefault(p =>
                p.Pid == pid &&
                string.Equals(p.Name, processName, StringComparison.OrdinalIgnoreCase));
            var stillIdle = _monitoring.ArgusEnabled &&
                _monitoring.InactiveSuspendMinutes > 0 &&
                _monitoring.Priorities.Count == 0 &&
                _lastForegroundByApp.TryGetValue(appKey, out var lastForeground) &&
                DateTime.UtcNow - lastForeground >=
                    TimeSpan.FromMinutes(_monitoring.InactiveSuspendMinutes);
            if (process is null || !stillIdle || _forgiven.ContainsKey(pid))
            {
                _processManager.resumeProcessById(pid);
                return;
            }

            _idleSuspended[pid] = new IdleSuspension(appKey, processName, process.Path);
            _suspensionWatches[pid] = new SuspensionWatch(
                processName, process.Path, DateTime.UtcNow, null, false);
            _feed.Push($"Suspended {processName}",
                $"unused for {_monitoring.InactiveSuspendMinutes} minutes", "action", processName);
            await BroadcastManagedIfChangedAsync();
        }
        finally
        {
            _idleSuspendPending.TryRemove(pid, out _);
        }
    }

    private static string NormalizeAppName(string? name) =>
        name?.Trim().ToLowerInvariant() ?? string.Empty;

    private static bool MatchesTarget(PolicyTarget target, string processName, string appName)
    {
        var candidate = string.Equals(target.Kind, "app", StringComparison.OrdinalIgnoreCase)
            ? appName
            : processName;
        return string.Equals(target.Name, candidate, StringComparison.OrdinalIgnoreCase);
    }

    private static bool MatchesAny(
        IEnumerable<PolicyTarget> targets, string processName, string appName) =>
        targets.Any(target => MatchesTarget(target, processName, appName));

    private static int FindPriorityRank(
        IReadOnlyList<PolicyTarget> priorities, string processName, string appName)
    {
        for (var rank = 0; rank < priorities.Count; rank++)
            if (MatchesTarget(priorities[rank], processName, appName))
                return rank;
        return -1;
    }

    private static bool IsNeverTouch(string processName) =>
        NeverTouch.Contains(processName) ||
        processName.StartsWith("python", StringComparison.OrdinalIgnoreCase);

    private static bool IsStructurallyProtected(
        int pid,
        string processName,
        IReadOnlyDictionary<int, ProcessReading> snapshotByPid)
    {
        if (pid == SelfPid || processName.StartsWith("opsis", StringComparison.OrdinalIgnoreCase))
            return true;

        var seen = new HashSet<int>();
        var currentPid = pid;
        while (seen.Add(currentPid) && snapshotByPid.TryGetValue(currentPid, out var process))
        {
            if (currentPid == SelfPid ||
                process.Name.StartsWith("opsis", StringComparison.OrdinalIgnoreCase))
                return true;
            if (process.ParentPid <= 0) break;
            currentPid = process.ParentPid;
        }

        return false;
    }

    // True means the ML-anomaly path may use reversible priority rungs but must not suspend.
    // Static-risk kills are evaluated before this method is called and are never gated here.
    private bool SuspendShielded(string appKey, DateTime now)
    {
        if (_firstSeenByApp.TryGetValue(appKey, out var firstSeen) &&
            now - firstSeen < NewAppGraceWindow)
            return true;

        // The timestamp is seeded for every live app; foreground membership proves real use.
        if (_foregroundApps.ContainsKey(appKey) &&
            _lastForegroundByApp.TryGetValue(appKey, out var lastFg) &&
            now - lastFg < RecentUseWindow)
            return true;

        return false;
    }

    private async Task RecordIfConfirmedAsync(Task<ActionOutcome> action, int pid, string processName, string actionType, bool predicted)
    {
        var outcome = await action;
        if (outcome != ActionOutcome.Executed)
        {
            await _actionHistory.RecordDeniedAsync(processName, actionType, outcome);
            return;
        }
        _metrics.RecordAction(predicted, 0, true);
        await _actionHistory.RecordAsync(processName, actionType, predicted);
        _suspensionWatches.TryRemove(pid, out _);
        FlushCpuSavings(pid);
        await BroadcastManagedIfChangedAsync();
    }

    private async Task CompleteRecoveryAsync(Task<ActionOutcome> action, int pid, Level attempted, Level revertTo)
    {
        if (await action == ActionOutcome.Executed)
        {
            if (revertTo == Level.Suspended)
                _suspensionWatches.TryRemove(pid, out _);
            if (attempted == Level.None) FlushCpuSavings(pid);
            return;
        }
        if (_state.TryGetValue(pid, out var s) && s.level == attempted)
        {
            _state[pid] = (revertTo, 0, 0);
            _feed.Push($"You denied the action on process {pid}", $"rolled back to {revertTo}", "denied");
            _logger.LogInformation("ArgusAI {Pid}: recovery denied - level rolled back to {Level}", pid, revertTo);
        }
    }

    private void UpdateCpuSavings(IReadOnlyDictionary<int, double> cpuById)
    {
        var now = DateTime.UtcNow;
        foreach (var (pid, current) in _cpuInterventions)
        {
            if (!cpuById.TryGetValue(pid, out var observed)) continue;
            var elapsed = Math.Clamp((now - current.LastSampleAt).TotalSeconds, 0, 10);
            var saved = Math.Max(0, current.ExpectedCpu - observed) / 100.0 * elapsed;
            _cpuInterventions.TryUpdate(pid, current with
            {
                LastSampleAt = now,
                CpuSecondsSaved = current.CpuSecondsSaved + saved,
            }, current);
        }
    }

    private void FlushCpuSavings(int pid)
    {
        if (!_cpuInterventions.TryRemove(pid, out var intervention)) return;
        _ = _actionHistory.AddCpuSavingsAsync(intervention.ProcessName,
            intervention.ActionType, intervention.CpuSecondsSaved);
    }

    // A successful confirmation/action task is not enough to prove NtSuspendProcess worked because
    // the native wrapper logs and absorbs OS failures. Start the watchdog clock only after the
    // collector confirms every process thread is suspended. Remove watches on resume, exit,
    // identity mismatch (PID reuse), or a request that never becomes suspended.
    private void ReconcileSuspensionWatches(IReadOnlyList<ProcessReading> snapshot)
    {
        if (_suspensionWatches.IsEmpty) return;

        var now = DateTime.UtcNow;
        var byPid = snapshot.ToDictionary(process => process.Pid);
        foreach (var (pid, watch) in _suspensionWatches)
        {
            if (!byPid.TryGetValue(pid, out var process) ||
                !string.Equals(process.Name, watch.ProcessName, StringComparison.OrdinalIgnoreCase) ||
                (!string.IsNullOrWhiteSpace(watch.ProcessPath) &&
                 !string.Equals(process.Path, watch.ProcessPath, StringComparison.OrdinalIgnoreCase)))
            {
                _suspensionWatches.TryRemove(pid, out _);
                continue;
            }

            if (process.IsSuspended)
            {
                if (watch.SuspendedAt is null)
                {
                    _suspensionWatches.TryUpdate(pid, watch with { SuspendedAt = now }, watch);
                    continue;
                }

                var durationMinutes = _monitoring.WatchdogMinutes;
                if (_monitoring.WatchdogEnabled &&
                    !watch.Notified &&
                    now - watch.SuspendedAt.Value >= TimeSpan.FromMinutes(durationMinutes))
                {
                    // Claim notification atomically before broadcasting. Even if Evaluate calls
                    // overlap, only the tick that wins this update can emit the reminder.
                    var notified = watch with { Notified = true };
                    if (_suspensionWatches.TryUpdate(pid, notified, watch))
                    {
                        _feed.Push(
                            $"{watch.ProcessName} is still suspended",
                            $"Argus has kept it paused for {durationMinutes} minutes",
                            "watchdog",
                            watch.ProcessName,
                            durationMinutes);
                        _logger.LogInformation(
                            "Argus watchdog notified for {Pid} ({Name}) after {Minutes} minute(s)",
                            pid,
                            watch.ProcessName,
                            durationMinutes);
                    }
                }
                continue;
            }

            if (watch.SuspendedAt is not null || now - watch.RequestedAt >= SuspensionConfirmationTimeout)
                _suspensionWatches.TryRemove(pid, out _);
        }
    }
}
