using Opsis.Backend.Analysis;
using Opsis.Backend.Collectors.CPU;
using Opsis.Backend.Models;

namespace Opsis.Backend.Services;

public class CpuService
{
    private readonly ILogger<CpuService> _logger;
    private readonly ICpuCollector _cpuCollector;
    private readonly CpuAnalyzer _cpuAnalyzer;

    public CpuService(ILogger<CpuService> logger, ICpuCollector cpuCollector, CpuAnalyzer cpuAnalyzer)
    {
        _logger = logger;
        _cpuCollector = cpuCollector;
        _cpuAnalyzer = cpuAnalyzer;
    }

    public CpuReading Collect()
    {
        float usage = _cpuCollector.GetUsage();
        float[] perCoreUsage =  _cpuCollector.GetPerCoreUsage();
        float temperature = _cpuCollector.GetTemperature();
        float powerDraw =  _cpuCollector.GetPowerDraw();
        float[] clockSpeed = _cpuCollector.GetClockSpeedPerCore();
        float voltage =  _cpuCollector.GetVoltage();
        float fanSpeed = _cpuCollector.GetFanSpeed();
        float baseClock = _cpuCollector.GetBaseClock();
        
        CpuReading reading = _cpuAnalyzer.Analyze(usage, perCoreUsage, temperature, powerDraw, clockSpeed,  voltage, fanSpeed, baseClock);
        //_logger.LogInformation("CPU reading: {reading}", reading.ToString());
        return reading;
    }
}

