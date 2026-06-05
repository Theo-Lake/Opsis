using Opsis.Backend.Models;

namespace Opsis.Backend.Services;

// Shared in-memory cache for process readings.
// Accessed by both ProcessCollectionService (writer) and Worker (reader).
public class ProcessCache
{
    private readonly object _lock = new object();
    private List<ProcessReading> _processes = new List<ProcessReading>();

    public void Update(List<ProcessReading> processes)
    {
        lock (_lock)
        {
            _processes = processes;
        }
    }

    public List<ProcessReading> Get()
    {
        lock (_lock)
        {
            return _processes;
        }
    }
}
