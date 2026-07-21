# Testing guide

Opsis currently relies mainly on build verification and manual full-stack checks. Automated unit
and integration coverage remains a project task.

## Fast validation

Run after backend changes:

```powershell
dotnet build src/backend/Opsis.Backend/Opsis.Backend.csproj --no-restore
```

Run after frontend or Tauri-facing TypeScript changes:

```powershell
cd src/frontend/opsis-ui
npm run build
```

Run `git diff --check` before committing to catch whitespace errors.

## Full-stack smoke test

1. Start the scorer, elevated backend, and Tauri app using `development.md`.
2. Confirm `GET /api/monitoring/state` succeeds.
3. Confirm live CPU, RAM, GPU, and process telemetry updates in the UI.
4. Enable Argus and confirm `/score` requests appear in the scorer output.
5. Disable Argus and confirm managed restrictions are released.
6. Restart the backend and confirm SignalR reconnects and startup settings are repushed.
7. Pause and resume monitoring.
8. Exercise database storage off/on without stopping live telemetry.

## Argus safety checklist

- [ ] Argus defaults off after backend startup.
- [ ] Kill permission defaults off after backend startup.
- [ ] Kills prompt even when Safe Mode is off.
- [ ] Turning Argus off while a confirmation is open prevents the old approval from acting.
- [ ] Denied actions do not increment executed-action metrics.
- [ ] Priorities, exclusions, `NeverTouch`, self PID, and forgiven PIDs remain protected.
- [ ] RAM anomalies use the intended fast path.
- [ ] New and recently used apps are capped at `Idle`, not suspended.
- [ ] A still-anomalous app can suspend promptly after its protection expires.
- [ ] The unused-process rule acts only on non-anomalous, previously foreground apps.
- [ ] Idle suspensions never enter predicted/reactive attribution.
- [ ] Static-risk kill evaluation is unaffected by the suspend shield.

## Notification checklist

- [ ] Grouping is off when `groupArgusNotifs` is missing.
- [ ] Repeated action, recovery, and info events for one named app update one live card.
- [ ] Updating a grouped card increments its count and resets its dismiss timer.
- [ ] Nameless events receive unique cards.
- [ ] Confirmation, risk, and watchdog cards never group.

## Database and retraining checklist

- [ ] Disabling storage stops new writes without stopping collection.
- [ ] Delete, optimize, and retrain do not overlap incompatible writes.
- [ ] Retraining hot-reloads the detector without restarting the scorer.
- [ ] Model evaluation belongs to the current detector artifact hash.
- [ ] Analytics distinguishes telemetry collected with and without Argus.

## Packaging checklist

- [ ] A clean machine does not require developer-installed Python, Node, Rust, or .NET unless
      explicitly chosen as a framework-dependent distribution.
- [ ] Scorer and backend use packaged resource paths, not repository-relative paths.
- [ ] Only one instance of each internal process runs.
- [ ] UI waits for backend readiness without freezing.
- [ ] Child processes terminate on application shutdown.
- [ ] Crash recovery does not create restart loops or duplicate processes.
- [ ] Elevation behaviour is tested from an installed build.
- [ ] Windows startup does not produce an unexpected UAC prompt.

## Tests still worth adding

Highest-value automated coverage:

1. `PolicyEngine` tests using a fake process manager and controllable time;
2. action-confirmation outcome and generation-boundary tests;
3. `MonitoringState` default and clamp tests;
4. SignalR setting synchronization tests;
5. frontend toast grouping tests with fake timers;
6. scorer contract tests for response fields and sustained streak behaviour;
7. packaged lifecycle tests for startup, readiness, crash, and shutdown.

