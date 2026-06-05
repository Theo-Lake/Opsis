using Opsis.Backend.Models;

namespace Opsis.Backend.Analysis;

public class ProcessAnalyzer
{
    //TODO analyze reading and do something with it (create more variables to indicate risk idk etc, also so it can be sent to AI)
    public ProcessReading Analyze(int pid, string name, string path, float cpuUsage, float ramUsage, float gpuUsage, string priority, int parentPid, string parentName, bool isSigned)
    {
        return new ProcessReading
        {
            Pid = pid,
            Name = name,
            Path = path,
            CpuUsage = cpuUsage,
            RamUsage = ramUsage,
            GpuUsage = gpuUsage,
            Priority = priority,
            ParentPid = parentPid,
            ParentName = parentName,
            IsSigned = isSigned
        };
    }
}