namespace Opsis.Backend;

// Shared singleton — Worker reads IsRunning each tick, Hub methods write to it.
public class MonitoringState
{
    public bool IsRunning { get; set; } = true;
}
