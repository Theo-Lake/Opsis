namespace Opsis.Backend.Services;

// Serializes heavyweight operations and provides a shared/exclusive gate at the persistence
// boundary. Normal telemetry/action writes take shared leases; delete, optimize, and retrain take
// an exclusive lease after stopping new Worker ticks through SystemActivityService.
public sealed class SystemOperationCoordinator
{
    private readonly SemaphoreSlim _operations = new(1, 1);
    private readonly SemaphoreSlim _turnstile = new(1, 1);
    private readonly SemaphoreSlim _persistence = new(1, 1);
    private readonly SemaphoreSlim _readerMutex = new(1, 1);
    private readonly SystemActivityService _activity;
    private int _readers;
    private int _activeActivity = (int)SystemActivity.Idle;

    public SystemOperationCoordinator(SystemActivityService activity) => _activity = activity;

    public SystemActivity CurrentActivity =>
        (SystemActivity)Volatile.Read(ref _activeActivity);

    public async ValueTask<IAsyncDisposable> AcquireAsync(
        SystemActivity activity,
        CancellationToken cancellationToken)
    {
        if (activity == SystemActivity.Idle)
            throw new ArgumentOutOfRangeException(nameof(activity), "An operation must have a busy activity.");

        await _operations.WaitAsync(cancellationToken);
        try
        {
            return await StartOperationAsync(activity, cancellationToken);
        }
        catch
        {
            _operations.Release();
            throw;
        }
    }

    // Used by destructive, user-initiated requests: do not silently queue behind another long job.
    public async ValueTask<IAsyncDisposable?> TryAcquireAsync(
        SystemActivity activity,
        CancellationToken cancellationToken)
    {
        if (!await _operations.WaitAsync(0, cancellationToken)) return null;
        try
        {
            return await StartOperationAsync(activity, cancellationToken);
        }
        catch
        {
            _operations.Release();
            throw;
        }
    }

    // Shared by every SQLite persistence writer. The turnstile prevents a continuous stream of
    // once-per-second writes from starving an exclusive maintenance operation.
    public async ValueTask<IAsyncDisposable> AcquirePersistenceWriteAsync(
        CancellationToken cancellationToken = default)
    {
        await _turnstile.WaitAsync(cancellationToken);
        _turnstile.Release();

        await _readerMutex.WaitAsync(cancellationToken);
        try
        {
            if (_readers == 0) await _persistence.WaitAsync(cancellationToken);
            _readers++;
        }
        finally
        {
            _readerMutex.Release();
        }

        return new AsyncLease(ReleaseSharedAsync);
    }

    private async ValueTask<IAsyncDisposable> StartOperationAsync(
        SystemActivity activity,
        CancellationToken cancellationToken)
    {
        Volatile.Write(ref _activeActivity, (int)activity);
        var activityPublished = false;
        var turnstileHeld = false;
        try
        {
            await _activity.SetAsync(activity);
            activityPublished = true;

            // Closing the turnstile blocks new writes; waiting for persistence drains writes that
            // were already in flight when the operation became active.
            await _turnstile.WaitAsync(cancellationToken);
            turnstileHeld = true;
            await _persistence.WaitAsync(cancellationToken);

            return new AsyncLease(async () =>
            {
                try
                {
                    Volatile.Write(ref _activeActivity, (int)SystemActivity.Idle);
                    await _activity.SetAsync(SystemActivity.Idle);
                }
                finally
                {
                    _persistence.Release();
                    _turnstile.Release();
                    _operations.Release();
                }
            });
        }
        catch
        {
            if (turnstileHeld) _turnstile.Release();
            Volatile.Write(ref _activeActivity, (int)SystemActivity.Idle);
            if (activityPublished) await _activity.SetAsync(SystemActivity.Idle);
            throw;
        }
    }

    private async ValueTask ReleaseSharedAsync()
    {
        await _readerMutex.WaitAsync();
        try
        {
            _readers--;
            if (_readers == 0) _persistence.Release();
        }
        finally
        {
            _readerMutex.Release();
        }
    }

    private sealed class AsyncLease(Func<ValueTask> release) : IAsyncDisposable
    {
        private Func<ValueTask>? _release = release;

        public ValueTask DisposeAsync()
        {
            var releaseOnce = Interlocked.Exchange(ref _release, null);
            return releaseOnce is null ? ValueTask.CompletedTask : releaseOnce();
        }
    }
}
