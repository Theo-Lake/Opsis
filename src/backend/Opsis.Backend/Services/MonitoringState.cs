namespace Opsis.Backend;

public sealed record PolicyTarget(string Name, string Kind);

internal sealed class PolicyTargetComparer : IEqualityComparer<PolicyTarget>
{
    public static readonly PolicyTargetComparer Instance = new();

    public bool Equals(PolicyTarget? x, PolicyTarget? y) =>
        ReferenceEquals(x, y) ||
        (x is not null && y is not null &&
         StringComparer.OrdinalIgnoreCase.Equals(x.Name, y.Name) &&
         StringComparer.OrdinalIgnoreCase.Equals(x.Kind, y.Kind));

    public int GetHashCode(PolicyTarget target) => HashCode.Combine(
        StringComparer.OrdinalIgnoreCase.GetHashCode(target.Name),
        StringComparer.OrdinalIgnoreCase.GetHashCode(target.Kind));
}

// Shared singleton — Worker reads IsRunning each tick, Hub methods write to it.
public class MonitoringState
{
    public bool IsRunning { get; set; } = true;

    // Settings toggle from the frontend: when on, EVERY Argus action needs a popup
    // confirmation; when off, only kills do (kills always ask, regardless).
    // Defaults ON: with no popup UI yet, every action parks and auto-denies - a free dry-run.
    public bool SafeMode { get; set; } = true;

    // Master Argus switch: off = no scoring, no policy, no actions (and anything currently
    // restricted gets released on the way out).
    // Fail closed on backend startup. The frontend restores the user's saved startup preference
    // after SignalR connects; until then no scoring or policy action is allowed.
    private volatile bool _argusEnabled;
    private long _argusGeneration;
    public bool ArgusEnabled => _argusEnabled;
    public long ArgusGeneration => Interlocked.Read(ref _argusGeneration);

    public void SetArgusEnabled(bool enabled)
    {
        _argusEnabled = enabled;
        Interlocked.Increment(ref _argusGeneration);
    }

    // Database-page storage switch. Collection, live telemetry, ML scoring, and policy evaluation
    // continue while this is false; only new telemetry persistence is skipped.
    public volatile bool StorageEnabled = true;

    // Settings permission for Argus-originated kills. Default OFF: a backend restart must never
    // grant more authority than the frontend has explicitly restored. Kills still always confirm.
    public volatile bool ArgusKillAllowed = false;

    // Suspended-process watchdog settings. The frontend pushes its persisted preference at startup;
    // PolicyEngine reads these values when deciding whether a one-shot reminder is due.
    private volatile bool _watchdogEnabled = true;
    private volatile int _watchdogMinutes = 10;

    public bool WatchdogEnabled => _watchdogEnabled;
    public int WatchdogMinutes => _watchdogMinutes;

    public void SetWatchdog(bool enabled, int minutes)
    {
        _watchdogEnabled = enabled;
        _watchdogMinutes = Math.Clamp(minutes, 1, 60);
    }

    // Suspend user-facing apps after they have remained out of the foreground for this long.
    // Zero disables the rule. PolicyEngine re-checks priorities before acting.
    private volatile int _inactiveSuspendMinutes;
    public int InactiveSuspendMinutes => _inactiveSuspendMinutes;

    public void SetInactiveSuspend(int minutes)
    {
        _inactiveSuspendMinutes = Math.Clamp(minutes, 0, 120);
    }

    // User's Priorities-page config, pushed live from the frontend (Hub.SetPriorities/SetExclusions).
    // Targets are explicitly either a process name or a tree-derived app name. Replaced wholesale
    // on each edit; volatile so the Argus tick thread sees the swap without a lock.
    //
    // Priorities are ORDERED - index 0 is rank 1 (the top medal) - because the boost level scales
    // with rank. Exclusions are an unordered set.
    private volatile PolicyTarget[] _priorities = Array.Empty<PolicyTarget>();
    private volatile HashSet<PolicyTarget> _exclusions = new(PolicyTargetComparer.Instance);

    // PolicyEngine protects these (never throttles/suspends/kills) AND boosts them, hardest at rank 1.
    public IReadOnlyList<PolicyTarget> Priorities => _priorities;

    // PolicyEngine leaves these alone entirely - a runtime extension of its NeverTouch floor.
    public IReadOnlySet<PolicyTarget> Exclusions => _exclusions;

    public void SetPriorities(IEnumerable<PolicyTarget> targets) =>
        _priorities = targets.Where(IsValidTarget).ToArray();

    public void SetExclusions(IEnumerable<PolicyTarget> targets) =>
        _exclusions = new HashSet<PolicyTarget>(targets.Where(IsValidTarget), PolicyTargetComparer.Instance);

    private static bool IsValidTarget(PolicyTarget target) =>
        !string.IsNullOrWhiteSpace(target.Name) &&
        (string.Equals(target.Kind, "app", StringComparison.OrdinalIgnoreCase) ||
         string.Equals(target.Kind, "process", StringComparison.OrdinalIgnoreCase));

    // "Threats neutralized today" for the Risk page: how many processes Argus killed or suspended
    // today (UTC). In-memory only - it's a live dashboard stat, not worth a table/write per event;
    // it resets at midnight and on restart.
    private readonly object _threatsLock = new();
    private int _threatsNeutralizedToday;
    private DateOnly _threatsDay = DateOnly.FromDateTime(DateTime.UtcNow);

    public int ThreatsNeutralizedToday
    {
        get { lock (_threatsLock) { RollThreatsDay(); return _threatsNeutralizedToday; } }
    }

    // Called from ProcessManager when a kill/suspend actually executes.
    public void RecordThreatNeutralized()
    {
        lock (_threatsLock) { RollThreatsDay(); _threatsNeutralizedToday++; }
    }

    private void RollThreatsDay()
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        if (today != _threatsDay) { _threatsDay = today; _threatsNeutralizedToday = 0; }
    }
}
