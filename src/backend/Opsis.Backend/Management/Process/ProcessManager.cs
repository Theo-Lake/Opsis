namespace Opsis.Backend.Management;
using System.Collections.Concurrent;
using System.Diagnostics;
using Opsis.Backend.Native;

public class ProcessManager : IProcessManager
{
    
    private readonly ILogger<ProcessManager> _logger;
    private readonly bool _safeMode = false; //TODO fetch frontend state
    private readonly ConcurrentDictionary<int, ProcessPriorityClass> _savedPriorities = new();

    public ProcessManager(ILogger<ProcessManager> logger)
    {
        _logger = logger;
    }

    public void openLocationbyId(int pid)
    {
        try
        {
            var path = Process.GetProcessById(pid).MainModule?.FileName
                       ?? throw new InvalidOperationException("Process path unavailable.");
            Process.Start("explorer.exe", $"/select,\"{path}\"");
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error in opening process location");
        }
    }

    public void killProcessById(int pid)
    {
        try
        {
            Process.GetProcessById(pid).Kill();
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error in killing process");
        }
    }

    public void suspendProcessById(int pid)
    {
        try
        {
            /*
             Handle asks windows for a handle to the process with pid, and requesting ONLY Suspend right
             which is the minimum needed, it returns IntPtr.Zero if it fails.
             */
            var handle = NativeMethods.OpenProcess(NativeMethods.PROCESS_SUSPEND_RESUME, false, pid);
            if (handle == IntPtr.Zero) throw new InvalidOperationException("Access denied or process not found");
            try { NativeMethods.NtSuspendProcess(handle); }
            finally { NativeMethods.CloseHandle(handle); }
        }
        catch (Exception e) 
        {
            _logger.LogError(e, "Error in suspending process");
        }
    }

    public void resumeProcessById(int pid)
    {
        try
        {
            var handle = NativeMethods.OpenProcess(NativeMethods.PROCESS_SUSPEND_RESUME, false, pid);
            if (handle == IntPtr.Zero) throw new InvalidOperationException("Access denied or process not found");
            try { NativeMethods.NtResumeProcess(handle); }
            finally { NativeMethods.CloseHandle(handle); }
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error in resuming process");
        }
    }

    public void setPriorityProcessById(int pid, ProcessPriorityClass priority)
    {
        try
        {
            var process = Process.GetProcessById(pid);
            _savedPriorities[pid] = process.PriorityClass; // remember it so restore has something to go back to
            process.PriorityClass = priority;
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error in setting priority process");
        }
    }

    public void restorePriorityProcessById(int pid)
    {
        try
        {
            var process = Process.GetProcessById(pid);
            process.PriorityClass = _savedPriorities.TryGetValue(pid, out var saved) ? saved : ProcessPriorityClass.Normal;
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error in restoring priority process");
        }
    }

    public string copyPathbyId(int pid)
    {
        try
        {
            return Process.GetProcessById(pid).MainModule?.FileName ?? "";
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error in copying process path");
            return "";
        }
    }

    public void AIautomation(string decision, int pid, ProcessPriorityClass priority)
    {
        try
        {
            if (_safeMode)
            {
                //TODO await frontend confirmation.
            }

            //TODO call AI automation decision and use ifs for deciding what to call.
                if (decision == "killProcess")
                {
                    _logger.LogInformation("ArgusAI Killing process " + pid);
                    killProcessById(pid);
                }

                if (decision == "suspendProcess")
                {
                    _logger.LogInformation("ArgusAI Suspending process " + pid);
                    suspendProcessById(pid);
                }

                if (decision == "resumeProcess")
                {
                    _logger.LogInformation("ArgusAI Resuming process " + pid);
                    resumeProcessById(pid);
                }

                if (decision == "setPriorityProcess")
                {
                    _logger.LogInformation("ArgusAI Setting priority process " + pid);
                    setPriorityProcessById(pid,  priority);
                }
                else if (decision == "restorePriorityProcess")
                {
                    _logger.LogInformation("ArgusAI Restoring priority process " + pid);
                    restorePriorityProcessById(pid);
                }
        }
        catch (Exception e)
        {
            Console.WriteLine(e);
            throw;
        }
    }
}