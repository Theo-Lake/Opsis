using Opsis.Backend.Models;

namespace Opsis.Backend.Management.Policy;

public sealed record ArgusManagedProcess(int? Pid, string Name, string Status, long Count = 1);

public interface IPolicyEngine
{
    void Evaluate(List<ProcessDiagnosis> diagnosis);
    Task<IReadOnlyList<ArgusManagedProcess>> SnapshotManagedAsync();
    Task ReleaseAndForgiveAsync(int pid);

    // Undo every restriction Argus currently holds (resume suspended, restore priorities).
    // Called when the user turns Argus off so nothing stays frozen behind its back.
    void ReleaseAll();
}
