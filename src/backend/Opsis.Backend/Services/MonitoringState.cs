namespace Opsis.Backend;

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
    public bool ArgusEnabled { get; set; } = true;

    // User's Priorities-page config, pushed live from the frontend (Hub.SetPriorities/SetExclusions).
    // Matched by process NAME, not PID: a PID churns and one app (Chrome, Discord) spans many the
    // user thinks of as a single app. Replaced wholesale on each edit; volatile so the Argus tick
    // thread sees the swap without a lock.
    //
    // Priorities are ORDERED - index 0 is rank 1 (the top medal) - because the boost level scales
    // with rank. Exclusions are an unordered set.
    private volatile string[] _priorities = Array.Empty<string>();
    private volatile HashSet<string> _exclusions = new(StringComparer.OrdinalIgnoreCase);

    // PolicyEngine protects these (never throttles/suspends/kills) AND boosts them, hardest at rank 1.
    public IReadOnlyList<string> Priorities => _priorities;

    // PolicyEngine leaves these alone entirely - a runtime extension of its NeverTouch floor.
    public IReadOnlySet<string> Exclusions => _exclusions;

    public void SetPriorities(IEnumerable<string> names) => _priorities = names.ToArray();

    public void SetExclusions(IEnumerable<string> names) =>
        _exclusions = new HashSet<string>(names, StringComparer.OrdinalIgnoreCase);
}
