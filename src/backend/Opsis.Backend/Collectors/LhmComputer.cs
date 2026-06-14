using LibreHardwareMonitor.Hardware;

namespace Opsis.Backend.Collectors;

// Shared LibreHardwareMonitor Computer instance — prevents loading the hardware driver twice.
// Only enable what you actually monitor; unused hardware types waste memory with 50-100+ sensors each.
public sealed class LhmComputer : IDisposable
{
    public Computer Computer { get; }

    public LhmComputer()
    {
        Computer = new Computer
        {
            IsCpuEnabled = true,
            IsGpuEnabled = true,
        };
        Computer.Open();
    }

    // Call once per Worker tick before any sensor reads — updates all enabled hardware together.
    public void Refresh()
    {
        foreach (var hardware in Computer.Hardware)
            hardware.Update();
    }

    public void Dispose() => Computer.Close();
}
