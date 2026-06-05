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
    public bool IsSigned { get; set; }
    
    // TODO: StartupPersistence — Phase 3, requires ETW

    public override string ToString()
    {
        return $"[{Pid}] {Name} | CPU: {CpuUsage:F1}% | RAM: {RamUsage:F1}MB | GPU: {GpuUsage:F1}% | " +
               $"Priority: {Priority} | Signed: {IsSigned} | Parent: {ParentName} ({ParentPid}) | Path: {Path}";
    }
}