namespace Opsis.Backend.Models;

//TODO Allow manual changes too
public class ProcessReading
{
    public int Pid { get; set; }
    public string Name { get; set; }
    public string Path { get; set; }
    public float CpuUsage { get; set; }
    public float RamUsage { get; set; }
    public float GpuUsage { get; set; }
    public string Priority { get; set; }
    public int ParentPid { get; set; }
    public string ParentName { get; set; }
    public int AppRootPid { get; set; }
    public string AppName { get; set; } = string.Empty;
    public bool IsSigned { get; set; }
    public float RiskScore { get; set; }
    public bool IsSuspicious { get; set; }
    public bool IsSuspended { get; set; }

    // TODO: StartupPersistence — Phase 3, requires ETW

    public override string ToString()
    {
        return $"\n [{Pid}] {Name} | CPU: {CpuUsage:F1}% | RAM: {RamUsage:F1}MB | GPU: {GpuUsage:F1}% | " +
               $"\n Priority: {Priority} | Signed: {IsSigned} | Risk: {RiskScore:F0} | Suspicious: {IsSuspicious} | " +
               $"\n Parent: {ParentName} ({ParentPid}) | Path: {Path}";
    }
}
