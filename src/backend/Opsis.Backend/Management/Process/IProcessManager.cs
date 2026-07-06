using System.Diagnostics;

namespace Opsis.Backend.Management;

public interface IProcessManager
{
    void killProcessById(int pid);
    void suspendProcessById(int pid);
    void resumeProcessById(int pid);
    void setPriorityProcessById(int pid, ProcessPriorityClass priority);
    void restorePriorityProcessById(int pid);
    void openLocationbyId(int pid);
    string copyPathbyId(int pid);

    // true = action executed; false = user denied it (or a popup for this pid was already pending)
    Task<bool> AIautomation(string decision, int pid, ProcessPriorityClass priority, string reason = "");

}