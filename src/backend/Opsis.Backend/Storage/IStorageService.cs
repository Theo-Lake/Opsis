using Opsis.Backend.Models;
namespace Opsis.Backend.Storage;

public interface IStorageService
{
    Task SaveTickAsync(CpuReading cpu, RamReading ram, GpuReading gpu, List<ProcessReading> processes);
    Task SaveCpuReadingAsync(CpuReading reading);
    Task SaveRamReadingAsync(RamReading reading);
    Task SaveGpuReadingAsync(GpuReading reading);
    Task SaveProcessReadingsAsync(List<ProcessReading> readings);
}
