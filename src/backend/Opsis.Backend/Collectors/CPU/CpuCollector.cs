using System.Diagnostics;

namespace Opsis.Backend.Collectors;

public class CpuCollector : ICpuCollector, IDisposable
{
    private readonly PerformanceCounter _cpuCounter;
    
    //Constructor

    public CpuCollector()
    {
        _cpuCounter = new PerformanceCounter("Processor", "% Processor Time", "_Total");
        _cpuCounter.NextValue(); // First reading is always 0.
    }
    
    public float GetUsage()
    {
        return _cpuCounter.NextValue();
    }

    // Constructor for Disposable to clean up performance counter after it is used.
    public void Dispose()
    {
        _cpuCounter.Dispose();
    }
    
    //TODO Per-core Usage
    //TODO CPU temperature
    //TODO Clock speed
    //TODO Voltage 
    //TODO power consumption
    //TODO fan speed 
    //TODO Thermal Throttling detection
}