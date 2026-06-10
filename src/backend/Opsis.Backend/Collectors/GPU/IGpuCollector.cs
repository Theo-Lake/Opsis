namespace Opsis.Backend.Collectors.GPU;

public interface IGpuCollector
{
    void Refresh();
    float GetGpuUsage();
    float GetVRamUsage();
    float GetVRamTotal();
    float GetGpuTemperature();
    float GetGpuClockSpeed();
    float GetGpuPowerDraw();
    
    //TODO add more later and check if these are the most important ones for optimisation
}