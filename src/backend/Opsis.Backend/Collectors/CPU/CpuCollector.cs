using System.Diagnostics;
using System.Management;
using LibreHardwareMonitor.Hardware;

namespace Opsis.Backend.Collectors.CPU;

public class CpuCollector : ICpuCollector, IDisposable
{
    private readonly PerformanceCounter _cpuCounter;
    private readonly Computer _computer;
    private readonly float _baseClock;
    
    private readonly ILogger<CpuCollector> _logger;
    
    //Constructor

    public CpuCollector(ILogger<CpuCollector> logger)
    {
        _logger = logger;
        // CPU Performance (Usage Counter)
        _cpuCounter = new PerformanceCounter("Processor", "% Processor Time", "_Total");
        _cpuCounter.NextValue(); // First reading is always 0.

        // Hardware Monitor Object meant to only Monitor the CPU.
        _computer = new Computer
        {
            IsCpuEnabled = true,
            IsMotherboardEnabled = true,
        };
        _computer.Open(); // Starts monitoring

        _baseClock = GetBaseClock();
        // TODO: Temperature, clock, and voltage sensors return null on i9-13950HX (Raptor Lake HX).
        // Known LibreHardwareMonitor bug — revisit when library adds support for this CPU.
    }

    public void Refresh()
    {
        foreach (var hardware in _computer.Hardware)
            hardware.Update();
    }

    // Returns the needed sensors for the CPU collection
    // IEnumerable allows for enumerating any type of data structure, list, array etc, and allows for methods like .Where .toList etc
    private IEnumerable<ISensor> GetSensors(SensorType type)
    {
        // Looping through all hardware components in CPU
        foreach (var hardware in _computer.Hardware)
        {
            // Looping through all sensors in current hardware
            foreach (var sensor in hardware.Sensors)
            {
                // filtering to only the needed sensor. Yield returns one sensor at a time (memory efficient)
                if(sensor.SensorType == type) yield return sensor;
            }
        }
    }

    public float GetBaseClock()
    {
        try
        {
            using var searcher = new ManagementObjectSearcher("SELECT MaxClockSpeed FROM Win32_Processor");
            foreach (ManagementObject obj in searcher.Get())
            {
                return Convert.ToSingle(obj["MaxClockSpeed"]);
            }

            _logger.LogInformation("Base clock could not be found (ManagementObjectSearcher Error), using standard of 3600.0");
            return 3600f;
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error in getting base clock");
            return -1f;
        }
    }
    
    public float GetUsage()
    {
        try
        {
            return _cpuCounter.NextValue();
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error in CPU counter");
            return -1f;
        }

    }

    public float[] GetPerCoreUsage()
    {
        try
        {
            // Sequence that holds Isensor Objects that can be enumerated/iterated
            IEnumerable<ISensor> sensors = GetSensors(SensorType.Load).Where(s => s.Name.Contains("Core"));

            List<float> coreUsages = new List<float>();

            foreach (var sensor in sensors)
            {
                coreUsages.Add(sensor.Value ?? -1f);
            }
            
            return coreUsages.ToArray();

        }
        catch (Exception e)
        {
            _logger.LogError(e, "Failed to get CPU Core usage");
            return Array.Empty<float>();
        }
        
    }

    public float GetTemperature()
    {
        try
        {
            ISensor? sensor = GetSensors(SensorType.Temperature).Where(s => s.Name.Contains("CPU Package"))
                .FirstOrDefault();


            if (sensor?.Value != null) return sensor.Value ?? -1f; //TODO doesnt this mean if its null it automatically returns -1f thus never passes to WMI fallback?
            
            // WMI fallback for unsupported hardware
            using var searcher = new ManagementObjectSearcher(@"root\WMI", "SELECT * FROM MSAcpi_ThermalZoneTemperature");
            foreach (ManagementObject obj in searcher.Get())
            {
                double temp = (Convert.ToDouble(obj["CurrentTemperature"]) - 2732) / 10.0;
                return (float)temp;
            }
            
           return -1f; 

        }
        catch (Exception e)
        {
            _logger.LogError(e, "Failed to get CPU Temperature");
            return -1f; // Since 0f can be a possible temp, the return value can be misleading, thus -1 displays an error.
        }
        
    }

    public float[] GetClockSpeedPerCore()
    {
        try
        {
            IEnumerable<ISensor> sensors = GetSensors(SensorType.Clock)
                .Where(s => s.Name.Contains("P-Core") || s.Name.Contains("E-Core"));

            List<float> clockSpeedsPerCore = new List<float>();

            foreach (var sensor in sensors)
            {
                clockSpeedsPerCore.Add(sensor.Value ?? -1f);
            }
            
            //TODO ETW 
            
            // WMI fallback if LibreHardwareMonitor returned no real values
            if (clockSpeedsPerCore.All(c => c == -1f))
            {
                using var searcher = new ManagementObjectSearcher("SELECT CurrentClockSpeed FROM Win32_Processor");
                foreach (ManagementObject obj in searcher.Get())
                    return new float[] { Convert.ToSingle(obj["CurrentClockSpeed"]) };
            }
            
            return clockSpeedsPerCore.ToArray();
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Failed to get CPU Clock Speed");
            return Array.Empty<float>();
        }
    }

    public float GetVoltage()
    {
        //TODO fix
        try
        {
            ISensor? sensor = GetSensors(SensorType.Voltage).Where(s => s.Name.Contains("CPU Core"))
                .FirstOrDefault();
            
            return sensor?.Value ?? -1f;
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Failed to get CPU Voltage");
            return -1f;
        }
        
    }

    public float GetPowerDraw()
    {
        //TODO fix
        try
        {
            ISensor? sensor = GetSensors(SensorType.Power).Where(s => s.Name.Contains("CPU Package"))
                .FirstOrDefault();
            float value = sensor?.Value ?? -1f;
            return value <= 0f ? -1f : value;
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Failed to get CPU PowerDraw");
            return -1f;
        }

    }

    public float GetFanSpeed()
    {   
        //TODO fix
        try
        {
            ISensor? sensor = GetSensors(SensorType.Fan).Where(s => s.Name.Contains("CPU"))
                .FirstOrDefault();
            
            return sensor?.Value ?? -1f;
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Failed to get CPU Fan");
            return -1f;
        }
    }          
    
    
    // Releases Windows hardware resources when the service shuts down.

    public void Dispose()
    {
        try
        {
            _cpuCounter.Dispose();
            _computer.Close();
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Failed to dispose CPUCollector");
        }
    }
    
}