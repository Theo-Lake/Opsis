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

    public async Task SaveCpuReadingAsync(CpuReading reading)
    {
        if (!_state.StorageEnabled) return;
        try
        {
            await using var writeLease = await _operations.AcquirePersistenceWriteAsync();
            using var context = await _contextFactory.CreateDbContextAsync();
            context.CpuReadings.Add(new CpuData
            {
                Timestamp = DateTime.UtcNow,
                Usage = reading.Usage,
                Status = reading.Status,
                Temperature = reading.Temperature,
                TemperatureStatus = reading.TemperatureStatus,
                AverageClock = reading.AverageClock,
                Voltage = reading.Voltage,
                PowerDraw = reading.PowerDraw,
                FanSpeed = reading.FanSpeed,
                IsThrottling = reading.IsThrottling,
                ArgusEnabled = _state.ArgusEnabled
            });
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
            context.RamReadings.Add(new RamData
            {
                Timestamp = DateTime.UtcNow,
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
                ArgusEnabled = _state.ArgusEnabled
            });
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
            context.GpuReadings.Add(new GpuData
            {
                Timestamp = DateTime.UtcNow,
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
                ArgusEnabled = _state.ArgusEnabled
            });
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

            // Top 10 CPU + top 10 RAM + all suspicious, deduplicated by PID
            var extremes = readings.OrderByDescending(p => p.CpuUsage).Take(10)
                .Union(readings.OrderByDescending(p => p.RamUsage).Take(10))
                .Union(readings.Where(p => p.IsSuspicious))
                .GroupBy(p => p.Pid).Select(g => g.First())
                .ToList();

            // Plus a bounded random sample of everything else, so quiet/typical processes
            // build up baseline coverage over time for anomaly-detection training data.
            var extremePids = extremes.Select(p => p.Pid).ToHashSet();
            var sample = readings.Where(p => !extremePids.Contains(p.Pid))
                .OrderBy(_ => _random.Next())
                .Take(RandomSampleSize);

            var toStore = extremes.Concat(sample);
            var argusEnabled = _state.ArgusEnabled;   // one read for the whole batch

            foreach (var process in toStore)
            {
                context.ProcessReadings.Add(new ProcessData
                {
                    Timestamp = DateTime.UtcNow,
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
                });
            }
            await context.SaveChangesAsync();
        }
        catch (Exception e)
        {
            _logger.LogError(e, "Error saving process readings");
        }
    }
}
