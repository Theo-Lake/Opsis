using Opsis.Backend.Models;
namespace Opsis.Backend.Storage;

public interface IStorageService
{
    Task SaveCpuReadingAsync(CpuReading reading);
    Task SaveRamReadingAsync(RamReading reading);
    Task SaveGpuReadingAsync(GpuReading reading);
    Task SaveProcessReadingsAsync(List<ProcessReading> readings);
}