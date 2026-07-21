using Opsis.Backend.Models;
using System.Diagnostics;
using System.Management;
using System.Security.Cryptography.X509Certificates;
using Opsis.Backend.Native;


namespace Opsis.Backend.Collectors.Processes;

public class ProcessCollector : IProcessCollector
{
    private readonly ILogger<IProcessCollector> _logger;
    private Dictionary<int, TimeSpan> _prevCpuTimes = new();
    private DateTime _prevSampleUtc = DateTime.MinValue;
    private readonly Dictionary<(int pid, string path), bool> _signatureCache = new();

    public ProcessCollector(ILogger<ProcessCollector> logger)
    {
        _logger = logger;
        
    }

    // Fetch all parent PIDs in one WMI query instead of one per process
    private Dictionary<int, int> GetAllParentPids()
    {
        var result = new Dictionary<int, int>();
        try
        {
            using var searcher = new ManagementObjectSearcher("SELECT ProcessId, ParentProcessId FROM Win32_Process");
            foreach (ManagementObject obj in searcher.Get())
                result[Convert.ToInt32(obj["ProcessId"])] = Convert.ToInt32(obj["ParentProcessId"]);
        }
        catch { }
        return result;
    }

    public List<ProcessReading> GetAllProcesses()
    {
        var processes = Process.GetProcesses();
        var sampleUtc = DateTime.UtcNow;
        var currentCpuTimes = new Dictionary<int, TimeSpan>();
        var namesByPid = new Dictionary<int, string>();
        var livePids = new HashSet<int>();

        foreach (var p in processes)
        {
            int pid;
            try { pid = p.Id; }
            catch { continue; }

            livePids.Add(pid);
            try { currentCpuTimes[pid] = p.TotalProcessorTime; }
            catch { currentCpuTimes[pid] = TimeSpan.Zero; }

            if (!namesByPid.ContainsKey(pid))
            {
                try { namesByPid[pid] = p.ProcessName; }
                catch { }
            }
        }

        var elapsed = _prevSampleUtc == DateTime.MinValue
            ? 0d
            : (sampleUtc - _prevSampleUtc).TotalMilliseconds * Environment.ProcessorCount;

        // Fetch all parent PIDs in one WMI query
        var parentPids = GetAllParentPids();

        List<ProcessReading> readings = new List<ProcessReading>();
        foreach (var process in processes)
        {
            try
            {
                process.Refresh();
                float cpuUsage = 0f;
                if (elapsed > 0d &&
                    currentCpuTimes.TryGetValue(process.Id, out TimeSpan currentCpuTime) &&
                    _prevCpuTimes.TryGetValue(process.Id, out TimeSpan previousCpuTime))
                {
                    cpuUsage = (float)((currentCpuTime - previousCpuTime).TotalMilliseconds / elapsed * 100);
                }

                int parentPid = parentPids.TryGetValue(process.Id, out int ppid) ? ppid : -1;
                string path = GetProcessPath(process);
                var signatureKey = (process.Id, path);
                if (!_signatureCache.TryGetValue(signatureKey, out bool isSigned))
                {
                    isSigned = IsProcessSigned(path);
                    _signatureCache[signatureKey] = isSigned;
                }

                readings.Add(new ProcessReading
                {
                    Pid = process.Id,
                    Name = process.ProcessName,
                    Path = path,
                    CpuUsage = cpuUsage,
                    GpuUsage = GetGpuUsage(process),
                    RamUsage = process.WorkingSet64 / 1024f / 1024f,
                    Priority = TryGetPriority(process),
                    IsSigned = isSigned,
                    IsSuspended = IsProcessSuspended(process),
                    ParentPid = parentPid,
                    ParentName = parentPid != -1 && namesByPid.TryGetValue(parentPid, out var parentName)
                        ? parentName
                        : string.Empty
                });
            }
            catch
            {
                continue;
            }
        }

        _prevCpuTimes = currentCpuTimes;
        _prevSampleUtc = sampleUtc;

        foreach (var key in _signatureCache.Keys.Where(key => !livePids.Contains(key.pid)).ToList())
            _signatureCache.Remove(key);

        return readings;
    }

    // Each call performs a full process collection cycle; prefer the shared ProcessCache for routine reads.
    public List<ProcessReading> GetTopCpuProcesses(int count)
    {
        return GetAllProcesses().OrderByDescending(p => p.CpuUsage).Take(count).ToList();
    }
    
    // Each call performs a full process collection cycle; prefer the shared ProcessCache for routine reads.
    public List<ProcessReading> GetTopRamProcesses(int count)
    {
        return GetAllProcesses().OrderByDescending(p => p.RamUsage).Take(count).ToList();
    }

    // Each call performs a full process collection cycle; prefer the shared ProcessCache for routine reads.
    public List<ProcessReading> GetTopGpuProcesses(int count)
    {
        return  GetAllProcesses().OrderByDescending(p => p.GpuUsage).Take(count).ToList();
    }

    public ProcessReading? GetProcessById(int id)
    {
        try
        {
            var process = Process.GetProcessById(id);
            return new ProcessReading
            {
                Pid = process.Id,
                Name = process.ProcessName,
                Path = GetProcessPath(process),
                RamUsage = process.WorkingSet64 / 1024f / 1024f,
                Priority = process.PriorityClass.ToString(),
                IsSigned = IsProcessSigned(GetProcessPath(process))
            };
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error getting process by ID");
            return null;
        }
    }

    // HELPER METHODS --------------------------------------------------------
    private string TryGetPriority(Process process)
    {
        IntPtr handle = NativeMethods.OpenProcess(
            NativeMethods.PROCESS_QUERY_LIMITED_INFORMATION, false, process.Id);

        if (handle == IntPtr.Zero) return "Unknown";

        try
        {
            return NativeMethods.GetPriorityClass(handle) switch
            {
                0x00000040 => "Idle",
                0x00004000 => "BelowNormal",
                0x00000020 => "Normal",
                0x00008000 => "AboveNormal",
                0x00000080 => "High",
                0x00000100 => "RealTime",
                _ => "Unknown"
            };
        }
        finally
        {
            NativeMethods.CloseHandle(handle);
        }
    }

    // A process counts as suspended only when EVERY one of its threads is parked in the
    // Wait/Suspended state — which is exactly what NtSuspendProcess produces (it bumps the
    // suspend count on all threads). A single running thread means it isn't suspended.
    // WaitReason throws unless the thread is actually waiting, so gate on ThreadState first.
    private bool IsProcessSuspended(Process process)
    {
        try
        {
            var threads = process.Threads;
            if (threads.Count == 0) return false;
            foreach (ProcessThread thread in threads)
            {
                if (thread.ThreadState != System.Diagnostics.ThreadState.Wait ||
                    thread.WaitReason != ThreadWaitReason.Suspended)
                    return false;
            }
            return true;
        }
        catch
        {
            return false;
        }
    }

    private String GetProcessPath(Process prc)
    {
        try
        {
            return prc.MainModule.FileName ?? string.Empty;
        }
        catch
        {
            return string.Empty;
        }
    }

    private bool IsProcessSigned(String path)
    {
        try
        {
            if (string.IsNullOrEmpty(path)) return false;
            X509Certificate cert = X509Certificate.CreateFromSignedFile(path);
            return cert != null;

        }
        catch
        {
            return false;
        }
    }

    private float GetGpuUsage(Process prc)
    {
        try
        {
            return 0f; //TODO ETW event tracing for windows
        }
        catch (Exception e)
        {
            Console.WriteLine(e);
            throw;
        }
    }
}

/*
Parent process (who spawned it)
Startup persistence detection (Phase 3)
*/
