using Opsis.Backend.Models;
using System.Diagnostics;
using System.Management;
using System.Security.Cryptography.X509Certificates;
using Opsis.Backend.Native;


namespace Opsis.Backend.Collectors.Processes;

public class ProcessCollector : IProcessCollector
{
    private readonly ILogger<IProcessCollector> _logger;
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
        // Snapshot 1 — record CPU time for all processes at the same moment
        var processes = Process.GetProcesses();
        var snapshot1 = new Dictionary<int, TimeSpan>();
        foreach (var p in processes)
        {
            try { snapshot1[p.Id] = p.TotalProcessorTime; }
            catch { snapshot1[p.Id] = TimeSpan.Zero; }
        }

        var startTime = DateTime.UtcNow;
        Thread.Sleep(500); // one sleep for ALL processes
        var elapsed = (DateTime.UtcNow - startTime).TotalMilliseconds * Environment.ProcessorCount;

        // Fetch all parent PIDs in one WMI query
        var parentPids = GetAllParentPids();

        // Snapshot 2 — record CPU time again after the delay
        List<ProcessReading> readings = new List<ProcessReading>();
        foreach (var process in processes)
        {
            try
            {
                process.Refresh();
                TimeSpan cpuTime2;
                try { cpuTime2 = process.TotalProcessorTime; }
                catch { cpuTime2 = TimeSpan.Zero; }

                float cpuUsage = 0f;
                if (snapshot1.TryGetValue(process.Id, out TimeSpan cpuTime1))
                    cpuUsage = (float)((cpuTime2 - cpuTime1).TotalMilliseconds / elapsed * 100);

                int parentPid = parentPids.TryGetValue(process.Id, out int ppid) ? ppid : -1;
                string path = GetProcessPath(process);
                readings.Add(new ProcessReading
                {
                    Pid = process.Id,
                    Name = process.ProcessName,
                    Path = path,
                    CpuUsage = cpuUsage,
                    GpuUsage = GetGpuUsage(process),
                    RamUsage = process.WorkingSet64 / 1024f / 1024f,
                    Priority = TryGetPriority(process),
                    IsSigned = IsProcessSigned(path),
                    IsSuspended = IsProcessSuspended(process),
                    ParentPid = parentPid,
                    ParentName = parentPid != -1 ? Process.GetProcessById(parentPid)?.ProcessName ?? string.Empty : string.Empty
                });
            }
            catch
            {
                continue;
            }
        }
        return readings;
    }

    public List<ProcessReading> GetTopCpuProcesses(int count)
    {
        return GetAllProcesses().OrderByDescending(p => p.CpuUsage).Take(count).ToList();
    }
    
    public List<ProcessReading> GetTopRamProcesses(int count)
    {
        return GetAllProcesses().OrderByDescending(p => p.RamUsage).Take(count).ToList();
    }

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

    private int GetParentPid(Process prc)
    {
        try
        {
            using var searcher = new ManagementObjectSearcher($"SELECT ParentProcessId FROM Win32_Process WHERE ProcessId = {prc.Id}");
            foreach (ManagementObject obj in searcher.Get())
            {
                return Convert.ToInt32(obj["ParentProcessId"]);
            }

            return -1;
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error getting parent process");
            return -1;
        }
    }

    //TODO fix performance issue because has to wait 500ms PER process.
    private float GetCpuUsage(Process prc)
    {
        try
        {
            DateTime startTime = DateTime.UtcNow; // current date and time in Universal time Coordinated.
            TimeSpan startCpuTime = prc.TotalProcessorTime;

            Thread.Sleep(500);
            
            prc.Refresh();
            TimeSpan endCpuTime = prc.TotalProcessorTime;
            DateTime endTime = DateTime.UtcNow;
            
            double cpuUsed = (endCpuTime - startCpuTime).TotalMilliseconds;
            double totalTime = (endTime - startTime).TotalMilliseconds * Environment.ProcessorCount;
            
            return (float)(cpuUsed / totalTime * 100);
        }
        catch
        {
            return 0f;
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