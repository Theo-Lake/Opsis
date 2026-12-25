namespace Opsis.Backend.Collectors.CPU;

public interface ICpuCollector
{
    void Refresh();
    float GetUsage();
    float[] GetPerCoreUsage();
    float GetTemperature();
    string GetTemperatureSource();
    float[] GetClockSpeedPerCore();
    float GetVoltage();
    float GetPowerDraw();
    float GetFanSpeed();
    float GetBaseClock();
    string GetProcessorName();
    int GetPCoreCount();
}
