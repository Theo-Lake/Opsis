using System.Diagnostics;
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
        _logger.LogInformation("Hardware count: {count}", _computer.Hardware.Count());


        _baseClock = GetBaseClock();

        // DEBUG: dump all sensor names to identify correct filter strings — remove after fixing sensor names
        foreach (var hardware in _computer.Hardware)
        {
            hardware.Update();
            foreach (var sensor in hardware.Sensors)
            {
                _logger.LogInformation("Sensor: {name} | Type: {type} | Value: {value}",
                    sensor.Name, sensor.SensorType, sensor.Value);
            }
        }
    }

    // Returns the needed sensors for the CPU collection
    // IEnumerable allows for enumerating any type of data structure, list, array etc, and allows for methods like .Where .toList etc
    private IEnumerable<ISensor> GetSensors(SensorType type)
    {
        // Looping through all hardware components in CPU
        foreach (var hardware in _computer.Hardware)
        {
            hardware.Update(); // Refreshes sensor readings for the current hardware
            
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
            //TODO get baseClock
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

            return sensor?.Value ?? -1f;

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

        try
        {
            ISensor? sensor = GetSensors(SensorType.Power).Where(s => s.Name.Contains("CPU Package"))
                .FirstOrDefault();
        
            return sensor?.Value ?? -1f;
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Failed to get CPU PowerDraw");
            return -1f;
        }

    }

    public float GetFanSpeed()
    {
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
        _cpuCounter.Dispose();
        _computer.Close();
    }
    
}