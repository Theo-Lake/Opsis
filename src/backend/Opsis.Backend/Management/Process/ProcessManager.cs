namespace Opsis.Backend.Management;
using System.Collections.Concurrent;
using System.Diagnostics;
using Opsis.Backend.Native;
using Opsis.Backend.TransportServices;

public class ProcessManager : IProcessManager
{
    
    private readonly ILogger<ProcessManager> _logger;
    private readonly MonitoringState _state; // holds SafeMode - read fresh each call so the frontend toggle applies live
    private readonly ConcurrentDictionary<int, ProcessPriorityClass> _savedPriorities = new();
    private readonly ActionConfirmation _actionConfirmation;

    public ProcessManager(ILogger<ProcessManager> logger, MonitoringState state, ActionConfirmation actionConfirmation)
    {
        _logger = logger;
        _state = state;
        _actionConfirmation = actionConfirmation;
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
            // TryAdd, not [] = : only the FIRST set saves - later escalations (BelowNormal -> Idle)
            // must not overwrite the user's true original priority with our own previous rung.
            _savedPriorities.TryAdd(pid, process.PriorityClass);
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
            _savedPriorities.TryRemove(pid, out _); // episode over - next one saves fresh (PID may be reused too)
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

    // Returns true when the action actually ran, false when the user denied it (or a popup for
    // this pid was already pending) - PolicyEngine uses this to roll back its ladder state.
    public async Task<ActionOutcome> AIautomation(string decision, int pid, ProcessPriorityClass priority, string reason = "")
    {
        try
        {
            if (!_state.ArgusEnabled)
                return ActionOutcome.PolicyDenied;
            var argusGeneration = _state.ArgusGeneration;

            // Kills ALWAYS ask; everything else asks only in SafeMode. The await parks this call
            // (no thread blocked) until the user answers ITS popup - other processes' popups run
            // in parallel.
            if (decision == "killProcess" || _state.SafeMode)
            {
                var confirmation = await _actionConfirmation.RequestAsync(decision, pid, reason);
                if (confirmation != ActionOutcome.Executed) return confirmation;
            }

                // The user may turn Argus off while a confirmation is open. Approval from an
                // older session must never execute after that boundary.
                if (!_state.ArgusEnabled || _state.ArgusGeneration != argusGeneration)
                    return ActionOutcome.PolicyDenied;

                if (decision == "killProcess")
                {
                    _logger.LogInformation("ArgusAI Killing process " + pid);
                    killProcessById(pid);
                    _state.RecordThreatNeutralized();
                }

                if (decision == "suspendProcess")
                {
                    _logger.LogInformation("ArgusAI Suspending process " + pid);
                    suspendProcessById(pid);
                    _state.RecordThreatNeutralized();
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
                    _logger.LogInformation("ArgusAI Restoring process priority " + pid);
                    restorePriorityProcessById(pid);
                }

                return ActionOutcome.Executed;
        }
        catch (Exception e)
        {
            // Must NOT rethrow: this runs fire-and-forget from PolicyEngine, so an escaping
            // exception becomes an unobserved task fault. Log and report "didn't run" instead.
            _logger.LogError(e, "AIautomation failed for {Decision} on {Pid}", decision, pid);
            return ActionOutcome.Failed;
        }
    }
}
