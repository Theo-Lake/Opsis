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
}
