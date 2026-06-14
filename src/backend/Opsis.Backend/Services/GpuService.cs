using Opsis.Backend.Analysis;
using Opsis.Backend.Collectors.GPU;
using Opsis.Backend.Models;

namespace Opsis.Backend.Services;

public class GpuService
{
    private readonly ILogger<GpuService> _logger;
    private readonly IGpuCollector _gpuCollector;
    private readonly GpuAnalyzer _gpuAnalyzer;
    
    public GpuService(ILogger<GpuService> logger, IGpuCollector gpuCollector, GpuAnalyzer gpuAnalyzer)
    {
        _logger = logger;
        _gpuCollector = gpuCollector;
        _gpuAnalyzer = gpuAnalyzer;
    }

    public GpuReading Collect()
    {
        float usage = _gpuCollector.GetGpuUsage();
        float temperature = _gpuCollector.GetGpuTemperature();
        float clockSpeed = _gpuCollector.GetGpuClockSpeed();
        float powerDraw = _gpuCollector.GetGpuPowerDraw();
        float vRamUsage = _gpuCollector.GetVRamUsage();
        float vRamTotal = _gpuCollector.GetVRamTotal();

        string gpuName = _gpuCollector.GetGpuName();
        GpuReading reading = _gpuAnalyzer.Analyze(usage, powerDraw, temperature, clockSpeed, vRamUsage, vRamTotal);
        reading.GpuName = gpuName;
        return reading;
        
        //TODO maybe analysis should only be drawing analysis of data and adding ONLY new variables and the reading should be built here:
        
        /*
         return new GpuReading{
            Usage = usage,
            Temperature = temperature,
            clockSpeed = clockspeed,
            PowerDraw = powerDraw,
            VRamUsage = vRamUsage,
            VRamTotal = vRamTotal,
            
            // New returned values by analysis which are values added in the reading model ofc.
            // This is only so that the analysis class can be made focused only for analysis.
         }
         */
    }
}