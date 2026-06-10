using System.Management;
using LibreHardwareMonitor.Hardware;

namespace Opsis.Backend.Collectors.GPU;

public class GpuCollector : IGpuCollector, IDisposable
{

    private readonly ILogger<GpuCollector> _logger;
    private readonly Computer _computer;
    public GpuCollector(ILogger<GpuCollector> logger)
    {
        _logger = logger;
        _computer = new Computer
        {
            IsGpuEnabled = true,
            //TODO check if anything else is needed.
        };
        
        _computer.Open();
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
    
    public void Refresh()
    {
        foreach (var hardware in _computer.Hardware)
            hardware.Update();
    }

    // HELPER METHODS ---------------------------------
    private IEnumerable<ISensor> GetSensors(SensorType type)
    {
        foreach (var hardware in _computer.Hardware)
            foreach (var sensor in hardware.Sensors)
                if (sensor.SensorType == type) yield return sensor;
    }

    public void Dispose()
    {
        _computer.Close();
    }

}


//TODO LibreHardwareMonitor will most likely not work for everything, WMI should be used as a fallback if it doesn't work.