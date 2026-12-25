using System.Diagnostics;

namespace Opsis.Backend.Management;

public enum ActionOutcome
{
    Executed,
    UserDenied,
    Expired,
    // Reserved for the future policy gate (for example, Allow Argus to kill). No current alpha
    // path emits this outcome, so its exported count is expected to remain zero for now.
    PolicyDenied,
    AlreadyPending,
    Failed,
}

public interface IProcessManager
{
    void killProcessById(int pid);
    void suspendProcessById(int pid);
    void resumeProcessById(int pid);
    void setPriorityProcessById(int pid, ProcessPriorityClass priority);
    void restorePriorityProcessById(int pid);
    void openLocationbyId(int pid);
    string copyPathbyId(int pid);

    Task<ActionOutcome> AIautomation(string decision, int pid, ProcessPriorityClass priority, string reason = "");

}
