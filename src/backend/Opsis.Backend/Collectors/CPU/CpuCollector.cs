using System.Diagnostics;
using System.Management;
using LibreHardwareMonitor.Hardware;
using Opsis.Backend.Collectors;

namespace Opsis.Backend.Collectors.CPU;

public class CpuCollector : ICpuCollector, IDisposable
{
    private readonly PerformanceCounter _cpuCounter;
    private readonly LhmComputer _lhm;
    private readonly float _baseClock;
    private readonly string _processorName;
    private readonly Lazy<int> _pCoreCount;
    private static readonly TimeSpan FallbackCacheTtl = TimeSpan.FromSeconds(5);
    private float _fallbackTemperature = -1f;
    private DateTime _fallbackTemperatureAt = DateTime.MinValue;
    private float[] _fallbackClockSpeeds = Array.Empty<float>();
    private DateTime _fallbackClockSpeedsAt = DateTime.MinValue;

    private readonly ILogger<CpuCollector> _logger;

    public CpuCollector(ILogger<CpuCollector> logger, LhmComputer lhm)
    {
        _logger = logger;
        _lhm = lhm;
        _cpuCounter = new PerformanceCounter("Processor", "% Processor Time", "_Total");
        _cpuCounter.NextValue(); // First reading is always 0.
        _baseClock = QueryBaseClockFromWmi();
        _processorName = QueryProcessorNameFromWmi();
        _pCoreCount = new Lazy<int>(QueryPCoreCount);
        // TODO: CPU temp/clock/power/voltage all read null because Windows Memory Integrity
        // (Core Isolation / HVCI) blocks LHM's Ring0 kernel driver — NOT a library bug, and NOT
        // an elevation issue (process is confirmed elevated). Verified: Memory Integrity is ON.
        // CPU load still works (OS-based) and GPU temps work (NVML, no driver needed). The WMI
        // fallback in GetTemperature() returns a misleading static ~45C — this is the "stuck on 45".
        // Proper fix needs an HVCI-compatible signed driver (like HWiNFO/Core Temp ship); interim
        // is to show N/A in the UI when the sensor is null instead of the fake WMI value.
    }

    // Refresh is now called on LhmComputer once per tick — do not call it here directly.
    public void Refresh() => _lhm.Refresh();

    private IEnumerable<ISensor> GetSensors(SensorType type)
    {
        foreach (var hardware in _lhm.Computer.Hardware)
            foreach (var sensor in hardware.Sensors)
                if (sensor.SensorType == type) yield return sensor;
    }

    public float GetBaseClock()
    {
        return _baseClock;
    }

    private float QueryBaseClockFromWmi()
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

            var now = DateTime.UtcNow;
            if (now - _fallbackTemperatureAt < FallbackCacheTtl)
                return _fallbackTemperature;

            _fallbackTemperatureAt = now;

            // WMI fallback for unsupported hardware
            using var searcher = new ManagementObjectSearcher(@"root\WMI", "SELECT * FROM MSAcpi_ThermalZoneTemperature");
            foreach (ManagementObject obj in searcher.Get())
            {
                double temp = (Convert.ToDouble(obj["CurrentTemperature"]) - 2732) / 10.0;
                _fallbackTemperature = (float)temp;
                return _fallbackTemperature;
            }

            _fallbackTemperature = -1f;
            return _fallbackTemperature;

        }
        catch (Exception e)
        {
            _logger.LogError(e, "Failed to get CPU Temperature");
            return -1f; // Since 0f can be a possible temp, the return value can be misleading, thus -1 displays an error.
        }
        
    }

    public string GetTemperatureSource()
    {
        try
        {
            return GetSensors(SensorType.Temperature)
                .Any(s => s.Name.Contains("CPU Package") && s.Value is > 0)
                ? "libre-hardware-monitor"
                : "wmi-fallback";
        }
        catch
        {
            return "unavailable";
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
                var now = DateTime.UtcNow;
                if (now - _fallbackClockSpeedsAt < FallbackCacheTtl)
                    return _fallbackClockSpeeds;

                _fallbackClockSpeedsAt = now;
                using var searcher = new ManagementObjectSearcher("SELECT CurrentClockSpeed FROM Win32_Processor");
                foreach (ManagementObject obj in searcher.Get())
                {
                    _fallbackClockSpeeds = new float[] { Convert.ToSingle(obj["CurrentClockSpeed"]) };
                    return _fallbackClockSpeeds;
                }

                _fallbackClockSpeeds = Array.Empty<float>();
                return _fallbackClockSpeeds;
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

    public int GetPCoreCount()
    {
        return _pCoreCount.Value;
    }

    private int QueryPCoreCount()
    {
        try
        {
            var pCores = GetSensors(SensorType.Clock)
                .Where(s => s.Name.Contains("P-Core"))
                .Select(s => s.Name)
                .Distinct()
                .Count();

            return pCores > 0 ? pCores : -1;
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Failed to get P-core count");
            return -1;
        }
    }

    public string GetProcessorName()
    {
        return _processorName;
    }

    private string QueryProcessorNameFromWmi()
    {
        try
        {
            using var searcher = new ManagementObjectSearcher("SELECT Name FROM Win32_Processor");
            foreach (ManagementObject obj in searcher.Get())
            {
                var name = obj["Name"]?.ToString()?.Trim() ?? "-1";
                // Strip verbose Intel/AMD prefixes, e.g. "13th Gen Intel(R) Core(TM) i9-13950HX @ 2.20GHz" → "i9-13950HX"
                name = System.Text.RegularExpressions.Regex.Replace(name, @"\s*@.*$", "");        // remove "@ XGHz"
                name = System.Text.RegularExpressions.Regex.Replace(name, @"\d+th Gen\s+", "");  // remove "13th Gen "
                name = System.Text.RegularExpressions.Regex.Replace(name, @"Intel\(R\)\s+", ""); // remove "Intel(R) "
                name = System.Text.RegularExpressions.Regex.Replace(name, @"AMD\s+", "");        // remove "AMD "
                name = System.Text.RegularExpressions.Regex.Replace(name, @"Core\(TM\)\s+", ""); // remove "Core(TM) "
                name = System.Text.RegularExpressions.Regex.Replace(name, @"Ryzen\s+\d+\s+", "Ryzen "); // shorten Ryzen
                return name.Trim();
            }
            return "-1";
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Failed to get processor name");
            return "-1";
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
    
    
    public void Dispose()
    {
        try { _cpuCounter.Dispose(); }
        catch (Exception e) { _logger.LogError(e, "Failed to dispose CpuCollector"); }
    }
    
}
