using System.Diagnostics;
using System.Management;

namespace Opsis.Backend.Collectors.RAM;

public class RamCollector: IRamCollector, IDisposable
{
    private readonly PerformanceCounter _ramCounter;
    private readonly PerformanceCounter _pageFileCounter;
    private readonly ILogger<RamCollector> _logger;

    private readonly float _totalRamGb;
    private readonly float _totalPageFileGb;

    public RamCollector(ILogger<RamCollector> logger)
    {
        _logger = logger;
        _ramCounter = new PerformanceCounter("Memory", "Available MBytes");
        _ramCounter.NextValue();
        _pageFileCounter = new PerformanceCounter("Paging File", "% Usage", "_Total");
        _pageFileCounter.NextValue();

        _totalRamGb = GetTotalRamFromWMI();
        _totalPageFileGb = GetTotalPageFileFromWMI();
    }

    public float GetAvailableRam()
    {
        try
        {
            return _ramCounter.NextValue() / 1024f;
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Failed to get available RAM");
            return -1f;
        }
    }

    public float GetPageFileUsed() 
    {
        try
        {
            return _totalPageFileGb * (_pageFileCounter.NextValue() / 100f);
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Failed to get page file used");
            return -1f;
        }
    }

    public float GetPageFileTotal()
    {
        try
        {
            return _totalPageFileGb;
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Failed to get page file total");
            return -1f;
        }
    }

    public float GetTotalRam()
    {
        try
        {
            return _totalRamGb;
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Failed to get total RAM");
            return -1f;
        }
    }

    public float GetUsedRam()
    {
        try
        {
            return _totalRamGb - GetAvailableRam();
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Failed to get used RAM");
            return -1f;
        }
    }

    public float GetPageFileAvailable()
    {
        try
        {
            return _totalPageFileGb - GetPageFileUsed();
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Failed to get page file available");
            return -1f;
        }
    }

    // HELPER METHODS --------------------------------------

    public float GetTotalPageFileFromWMI()
    {
        try
        {
            using var searcher = new ManagementObjectSearcher("SELECT AllocatedBaseSize FROM Win32_PageFileUsage");
            foreach (ManagementObject obj in searcher.Get())
                return Convert.ToSingle(obj["AllocatedBaseSize"]) / 1024f;
            return -1f;
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error in getting total page file gb from WMI");
            return -1f;
        }
    }

    public float GetTotalRamFromWMI()
    {
        try
        {
            using var searcher =
                new ManagementObjectSearcher("SELECT TotalVisibleMemorySize FROM Win32_OperatingSystem");
            foreach (ManagementObject obj in searcher.Get())
                return Convert.ToSingle(obj["TotalVisibleMemorySize"]) / 1024f / 1024f;
            return -1f;
        }
        catch (Exception e)
        {
            _logger.LogError(e,"Error in getting total RAM gb from WMI");
            return -1f;
        }
    }

    public void Dispose()
    {
        try
        {
            _ramCounter.Dispose();
            _pageFileCounter.Dispose();
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error in dispose RAMCollector");
        }
    }
}


//TODO Memory Pressure Detection