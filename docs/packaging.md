# Packaging plan

## Current state

Opsis is not yet a complete single-launch package. `npm run tauri build` builds the React/Tauri
desktop application, but the .NET backend, Python scorer, model artifacts, and their lifecycle are
still external development processes.

The desired user experience is:

```text
User launches Opsis.exe
  -> internal services start
  -> scorer becomes ready
  -> backend becomes ready
  -> UI connects
  -> one tray application represents Opsis
```

“One executable” should mean one user-facing launcher. The installed application may contain
private backend and scorer executables and model resources.

## Proposed installed layout

```text
Opsis/
├─ Opsis.exe                 Tauri host and user-facing launcher
└─ resources/
   ├─ Opsis.Backend.exe
   ├─ Opsis.Scorer.exe
   └─ model/
      ├─ opsis_detector.joblib
      └─ model_evaluation.json
```

Exact bundle paths should be resolved through Tauri's resource APIs rather than assumed from the
current working directory.

## Recommended implementation order

1. Finish and stabilize core features.
2. Add explicit health/readiness endpoints for scorer and backend.
3. Pin Python dependencies and reproduce the scorer environment from a clean checkout.
4. Publish the .NET backend and verify it outside the repository.
5. Freeze the scorer into a Windows executable and verify artifact loading.
6. Add Tauri external binaries/sidecars and Rust-side supervision.
7. Define graceful shutdown and crash-restart policy.
8. Resolve elevation architecture.
9. Build and test the Windows installer.
10. Add Windows autostart only after installed lifecycle tests pass.

## Startup sequence

Do not rely on simultaneous process creation. Use readiness gates:

```text
Tauri setup
  ├─ acquire single-instance ownership
  ├─ start scorer
  ├─ wait for scorer readiness with timeout
  ├─ start backend
  ├─ wait for backend readiness with timeout
  └─ show connected UI or an actionable startup error
```

The React SignalR client already retries, but the launcher should still expose clear service
status so the splash screen can distinguish “starting” from “failed.”

## Elevation decision

The backend currently requests `requireAdministrator`. A normal Tauri autostart entry cannot
silently bypass Windows UAC. Before packaging, choose and test one of these designs:

### Option A: remove mandatory elevation

Run the backend as the interactive user and confirm every supported collector and process action
works for the intended targets. This gives the simplest sidecar and autostart lifecycle, but it
must not be assumed safe without testing.

### Option B: split privileged operations

Keep telemetry, foreground tracking, policy, and the UI in the user session. Move only operations
that require elevation into a small, authenticated privileged service. This is the strongest
long-term design but requires a secure IPC boundary and installer work.

### Option C: elevated scheduled task

Install a highest-privilege task that starts the backend/scorer at user logon, while Tauri
autostart launches the normal UI. This is a practical intermediate design, but lifecycle and
updates are split between two startup owners.

Running the entire desktop UI as administrator is not recommended.

## Windows startup

The existing Settings toggle currently persists UI state only. Later, wire it to the official
Tauri autostart plugin for the user-facing application. Do this after the packaged lifecycle and
elevation approach are fixed; otherwise Windows may launch a UI that cannot start its services.

## Release criteria

Before calling the package complete:

- install and uninstall work on a clean Windows account;
- no source-tree or developer virtual-environment paths are required;
- model artifacts are present and validated;
- only one backend and scorer run;
- unexpected child termination is visible and recoverable;
- closing or quitting Opsis follows the documented tray and service lifecycle;
- updates replace all compatible components together;
- startup and elevation behaviour are predictable;
- logs are written to an accessible per-user or system location;
- the executable and installer are code signed for distribution.

