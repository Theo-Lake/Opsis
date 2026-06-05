using Opsis.Backend.Models;

namespace Opsis.Backend.Collectors.Processes;

public interface IProcessCollector
{
    List<ProcessReading> GetAllProcesses();
    ProcessReading? GetProcessById(int id);
    List<ProcessReading> GetTopCpuProcesses(int count);
    List<ProcessReading> GetTopRamProcesses(int count);
    
    List<ProcessReading> GetTopGpuProcesses(int count);
    //TODO ETW 

}