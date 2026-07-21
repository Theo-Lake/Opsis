using Opsis.Backend.Collectors;

namespace Opsis.Backend.Services;

// Refreshes LibreHardwareMonitor sensors on its own loop, OFF the Worker tick's critical path.
// A hardware Update() costs hundreds of ms (GPU driver queries especially), and the tick only
// needs the latest computed values - it reads them from the shared Computer without waiting.
public class LhmRefreshService : BackgroundService
{
    private readonly ILogger<LhmRefreshService> _logger;
    private readonly LhmComputer _lhm;

    public LhmRefreshService(ILogger<LhmRefreshService> logger, LhmComputer lhm)
    {
        _logger = logger;
        _lhm = lhm;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                // Off the async path on purpose - Update() is blocking native code.
                await Task.Run(() => _lhm.Refresh(), stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
            catch (Exception e)
            {
                _logger.LogError(e, "LHM sensor refresh failed.");
            }

            try { await Task.Delay(3000, stoppingToken); }
            catch (OperationCanceledException) { break; }
        }
    }
}
