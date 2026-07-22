using Microsoft.EntityFrameworkCore;
using Opsis.Backend.Models;
using Opsis.Backend.Services;
using Opsis.Backend.Storage.Entities;

namespace Opsis.Backend.Storage;

public class StorageService : IStorageService
{
    private readonly ILogger<StorageService> _logger;
    private readonly IDbContextFactory<OpsisDbContext> _contextFactory;
    private readonly MonitoringState _state; // read Argus on/off at save time to label each row
    private readonly SystemOperationCoordinator _operations;
    private static readonly Random _random = new();

    private const int RandomSampleSize = 15;

    public StorageService(IDbContextFactory<OpsisDbContext> contextFactory, ILogger<StorageService> logger,
        MonitoringState state, SystemOperationCoordinator operations)
    {
        _contextFactory = contextFactory;
        _logger = logger;
        _state = state;
        _operations = operations;
    }

    public async Task SaveTickAsync(CpuReading cpu, RamReading ram, GpuReading gpu,
        List<ProcessReading> processes)
    {
        if (!_state.StorageEnabled) return;
        try
        {
            await using var writeLease = await _operations.AcquirePersistenceWriteAsync();
            await using var context = await _contextFactory.CreateDbContextAsync();
            var timestamp = DateTime.UtcNow;
            var argusEnabled = _state.ArgusEnabled;

            context.CpuReadings.Add(ToCpuData(cpu, timestamp, argusEnabled));
            context.RamReadings.Add(ToRamData(ram, timestamp, argusEnabled));
            context.GpuReadings.Add(ToGpuData(gpu, timestamp, argusEnabled));
            context.ProcessReadings.AddRange(ToProcessData(processes, timestamp, argusEnabled));
            await context.SaveChangesAsync();
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error saving telemetry tick");
        }
    }

    public async Task SaveCpuReadingAsync(CpuReading reading)
    {
        if (!_state.StorageEnabled) return;
        try
        {
            await using var writeLease = await _operations.AcquirePersistenceWriteAsync();
            using var context = await _contextFactory.CreateDbContextAsync();
            context.CpuReadings.Add(ToCpuData(reading, DateTime.UtcNow, _state.ArgusEnabled));
            await context.SaveChangesAsync();
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error saving CPU reading");
        }
    }

    public async Task SaveRamReadingAsync(RamReading reading)
    {
        if (!_state.StorageEnabled) return;
        try
        {
            await using var writeLease = await _operations.AcquirePersistenceWriteAsync();
            using var context = await _contextFactory.CreateDbContextAsync();
            context.RamReadings.Add(ToRamData(reading, DateTime.UtcNow, _state.ArgusEnabled));
            await context.SaveChangesAsync();
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error saving RAM reading");
        }
    }

    public async Task SaveGpuReadingAsync(GpuReading reading)
    {
        if (!_state.StorageEnabled) return;
        try
        {
            await using var writeLease = await _operations.AcquirePersistenceWriteAsync();
            using var context = await _contextFactory.CreateDbContextAsync();
            context.GpuReadings.Add(ToGpuData(reading, DateTime.UtcNow, _state.ArgusEnabled));
            await context.SaveChangesAsync();
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error saving GPU reading");
        }
    }

    public async Task SaveProcessReadingsAsync(List<ProcessReading> readings)
    {
        if (!_state.StorageEnabled) return;
        try
        {
            await using var writeLease = await _operations.AcquirePersistenceWriteAsync();
            using var context = await _contextFactory.CreateDbContextAsync();

            context.ProcessReadings.AddRange(
                ToProcessData(readings, DateTime.UtcNow, _state.ArgusEnabled));
            await context.SaveChangesAsync();
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error saving process readings");
        }
    }

    private static CpuData ToCpuData(CpuReading reading, DateTime timestamp, bool argusEnabled) => new()
    {
        Timestamp = timestamp,
        Usage = reading.Usage,
        Status = reading.Status,
        Temperature = reading.Temperature,
        TemperatureStatus = reading.TemperatureStatus,
        AverageClock = reading.AverageClock,
        Voltage = reading.Voltage,
        PowerDraw = reading.PowerDraw,
        FanSpeed = reading.FanSpeed,
        IsThrottling = reading.IsThrottling,
        ArgusEnabled = argusEnabled
    };

    private static RamData ToRamData(RamReading reading, DateTime timestamp, bool argusEnabled) => new()
    {
        Timestamp = timestamp,
        TotalGb = reading.TotalGb,
        UsedGb = reading.UsedGb,
        AvailableGb = reading.AvailableGb,
        UsagePercentage = reading.UsagePercentage,
        Pressure = reading.Pressure,
        PageFileUsedGb = reading.PageFileUsedGb,
        PageFileTotalGb = reading.PageFileTotalGb,
        PageFileUsedPercentage = reading.PageFileUsedPercentage,
        PageFileAvailableGb = reading.PageFileAvailableGb,
        IsPageFileActive = reading.IsPageFileActive,
        ArgusEnabled = argusEnabled
    };

    private static GpuData ToGpuData(GpuReading reading, DateTime timestamp, bool argusEnabled) => new()
    {
        Timestamp = timestamp,
        Usage = reading.Usage,
        Status = reading.Status,
        Temperature = reading.Temperature,
        TemperatureStatus = reading.TemperatureStatus,
        ClockSpeed = reading.ClockSpeed,
        PowerDraw = reading.PowerDraw,
        VRamUsage = reading.VRamUsage,
        VRamTotal = reading.VRamTotal,
        VRamUsagePercent = reading.VRamUsagePercent,
        IsVRamPressure = reading.IsVRamPressure,
        ArgusEnabled = argusEnabled
    };

    private static IEnumerable<ProcessData> ToProcessData(
        List<ProcessReading> readings, DateTime timestamp, bool argusEnabled)
    {
        // Top 10 CPU + top 10 RAM + all suspicious, deduplicated by PID.
        var extremes = readings.OrderByDescending(p => p.CpuUsage).Take(10)
            .Union(readings.OrderByDescending(p => p.RamUsage).Take(10))
            .Union(readings.Where(p => p.IsSuspicious))
            .GroupBy(p => p.Pid).Select(g => g.First())
            .ToList();

        // Keep baseline coverage by retaining the existing bounded random sample.
        var extremePids = extremes.Select(p => p.Pid).ToHashSet();
        var sample = readings.Where(p => !extremePids.Contains(p.Pid))
            .OrderBy(_ => _random.Next())
            .Take(RandomSampleSize);

        return extremes.Concat(sample).Select(process => new ProcessData
        {
            Timestamp = timestamp,
            ArgusEnabled = argusEnabled,
            Pid = process.Pid,
            Name = process.Name,
            Path = process.Path,
            CpuUsage = process.CpuUsage,
            RamUsage = process.RamUsage,
            GpuUsage = process.GpuUsage,
            Priority = process.Priority,
            ParentPid = process.ParentPid,
            ParentName = process.ParentName,
            IsSigned = process.IsSigned,
            RiskScore = process.RiskScore,
            IsSuspicious = process.IsSuspicious
        }).ToList();
    }
}
