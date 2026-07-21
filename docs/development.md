# Development guide

## Prerequisites

- Windows 10 or 11
- Node.js 20+
- Rust stable and the Tauri Windows prerequisites
- .NET 8 SDK
- Python with FastAPI, Uvicorn, pandas, joblib, scikit-learn, and the scorer's other imports

The repository currently contains `src/ml/.venv-ml` in the working environment, but a fresh clone
should not assume that a virtual environment is portable. Dependency pinning and a reproducible
Python bootstrap file are still needed before distribution.

## Start the full stack

Use three terminals.

### Scorer

```powershell
cd src/ml
.\.venv-ml\Scripts\Activate.ps1
cd model
python use/run.py
```

Expected address: `http://127.0.0.1:8077`.

`use/run.py` changes to the model directory before starting Uvicorn, ensuring relative artifact
paths resolve correctly. Running from an arbitrary working directory can prevent the detector
bundle from loading.

### Backend

```powershell
cd src/backend/Opsis.Backend
dotnet restore
dotnet run
```

Expected address: `http://localhost:5000`. Run elevated when required by the administrator
manifest. Keeping this working directory also keeps the development `opsis.db` location
predictable.

### Frontend

```powershell
cd src/frontend/opsis-ui
npm install
npm run tauri dev
```

Vite runs on `http://localhost:1420`; Tauri opens the desktop window. The backend CORS policy
currently allows that development origin.

## Useful checks

```powershell
Invoke-RestMethod http://localhost:5000/api/monitoring/state
Invoke-RestMethod http://localhost:5000/api/argus/managed-processes
Invoke-RestMethod http://127.0.0.1:8077/model-metrics
```

The scorer prints one summary per scoring tick while Argus is enabled. If it stays quiet, confirm
that Argus is enabled and that the backend can reach port 8077.

## Build commands

Backend:

```powershell
dotnet build src/backend/Opsis.Backend/Opsis.Backend.csproj --no-restore
```

React production build:

```powershell
cd src/frontend/opsis-ui
npm run build
```

Current Tauri bundle:

```powershell
cd src/frontend/opsis-ui
npm run tauri build
```

The current Tauri bundle contains the desktop application only. It is not yet a complete Opsis
distribution because the backend, scorer, model artifacts, and lifecycle supervision are not
bundled.

## Common problems

### `No module named uvicorn`

The active Python interpreter does not contain the scorer dependencies. Activate the intended
virtual environment and verify `python -m uvicorn --version`.

### Backend elevation or access errors

The backend requests administrator privileges. Start it from an elevated terminal and do not
remove the manifest requirement without testing every supported process and hardware operation.

### UI never receives telemetry

Check port 5000, `/api/monitoring/state`, and the browser/Tauri console. The SignalR client retries
the initial connection and reconnects every three seconds.

### Argus shows no model activity

Check port 8077 and `/model-metrics`. Argus also defaults off at backend startup; the UI must
explicitly restore the user's saved startup state.

## Change discipline

- Keep scorer detection separate from policy decisions.
- Treat existing working-tree changes as belonging to their author.
- Build the affected component after changes.
- Update these documents when ports, process ownership, startup commands, or safety invariants
  change.

