using System.Management;
using LibreHardwareMonitor.Hardware;
using Opsis.Backend.Collectors;

namespace Opsis.Backend.Collectors.GPU;

public class GpuCollector : IGpuCollector, IDisposable
{
    private readonly ILogger<GpuCollector> _logger;
    private readonly LhmComputer _lhm;

    public GpuCollector(ILogger<GpuCollector> logger, LhmComputer lhm)
    {
        _logger = logger;
        _lhm = lhm;
    }

    public float GetGpuUsage()
    {
        try
        {
            ISensor? sensor = GetSensors(SensorType.Load).Where(s => s.Name.Contains("GPU Core")).FirstOrDefault();
            //TODO maybe performance counter? idk
            return sensor.Value ?? -1f;
        }
        catch (Exception e)
        {
            Console.WriteLine(e);
            throw;
        }
    }

    public float GetVRamUsage()
    {
        try
        {
            ISensor? sensor = GetSensors(SensorType.SmallData).Where(s => s.Name.Contains("GPU Memory Used")).FirstOrDefault();
            return (sensor?.Value ?? -1f) / 1024f; 
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error in getting VRAM usage");
            return -1f;
        }
    }

    public float GetVRamTotal()
    {
        try
        {
            ISensor? sensor = GetSensors(SensorType.SmallData).Where(s => s.Name.Contains("GPU Memory Total")).FirstOrDefault();
            return (sensor?.Value ?? -1f) / 1024f;
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error in getting VRAM total");
            return -1f;
        }
    }

    public float GetGpuTemperature()
    {
        try
        {
            ISensor? sensors = GetSensors(SensorType.Temperature).Where(s=>s.Name.Contains("GPU")).FirstOrDefault();
            
            return sensors.Value ?? -1f;
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error in getting Gpu temperature");
            return -1f;
        }
    }

    public float GetGpuClockSpeed()
    {
        try
        {
            ISensor? sensors = GetSensors(SensorType.Clock).Where(s => s.Name.Contains("GPU")).FirstOrDefault();
            
            return sensors.Value ?? -1f;
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error in getting Gpu clock speed");
            return -1f;
        }
    }

    public float GetGpuPowerDraw()
    {
        try
        {
            ISensor? sensors = GetSensors(SensorType.Power).Where(s=>s.Name.Contains("GPU")).FirstOrDefault();
            
            return sensors.Value ?? -1f;
            
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error in getting GPU power draw");
            return -1f;
        }
    }
    
    public string GetGpuName()
    {
        try
        {
            var gpu = _lhm.Computer.Hardware
                .FirstOrDefault(h => h.HardwareType == HardwareType.GpuNvidia
                                  || h.HardwareType == HardwareType.GpuAmd
                                  || h.HardwareType == HardwareType.GpuIntel);
            var name = gpu?.Name?.Trim() ?? "-1";
            name = System.Text.RegularExpressions.Regex.Replace(name, @"NVIDIA GeForce ", "");
            name = System.Text.RegularExpressions.Regex.Replace(name, @"AMD Radeon ", "");
            name = System.Text.RegularExpressions.Regex.Replace(name, @"Intel Arc ", "Arc ");
            name = System.Text.RegularExpressions.Regex.Replace(name, @"\s*Laptop GPU", "");
            name = System.Text.RegularExpressions.Regex.Replace(name, @"\s*Mobile", "");
            return name.Trim();
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Failed to get GPU name");
            return "-1";
        }
    }

    // Refresh is now delegated to the shared LhmComputer — calling it here updates both CPU and GPU sensors.
    public void Refresh() => _lhm.Refresh();

    private IEnumerable<ISensor> GetSensors(SensorType type)
    {
        foreach (var hardware in _lhm.Computer.Hardware)
            foreach (var sensor in hardware.Sensors)
                if (sensor.SensorType == type) yield return sensor;
    }

    public void Dispose() { }

}


//TODO LibreHardwareMonitor will most likely not work for everything, WMI should be used as a fallback if it doesn't work.