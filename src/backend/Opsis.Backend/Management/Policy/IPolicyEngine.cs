using Opsis.Backend.Models;

namespace Opsis.Backend.Management.Policy;

public interface IPolicyEngine
{
    void Evaluate(List<ProcessDiagnosis> diagnosis);

    // Undo every restriction Argus currently holds (resume suspended, restore priorities).
    // Called when the user turns Argus off so nothing stays frozen behind its back.
    void ReleaseAll();
}