# Opsis

Opsis is a Windows desktop observability and process-management application. It combines live
CPU, RAM, GPU, process, and risk telemetry with Argus, an ML-assisted engine that diagnoses
unusual process behaviour and applies safety-gated policy actions.

## Project status

Opsis is under active development. Development currently runs as three processes:

1. a Python FastAPI scorer on `127.0.0.1:8077`;
2. a .NET 8 backend on `localhost:5000`;
3. a React/Tauri desktop application whose development server uses `localhost:1420`.

The final single-launch Windows package and Windows-startup integration are planned but are not
implemented yet. A current Tauri build does not automatically bundle or launch the backend and
scorer.

## Quick start

Prerequisites:

- Windows
- Node.js 20 or newer
- Rust stable
- .NET 8 SDK
- Python environment with the dependencies used by `src/ml/model/scorer.py`

Start each component in a separate terminal, in this order.

### 1. Argus scorer

```powershell
cd src/ml
.\.venv-ml\Scripts\Activate.ps1
cd model
python use/run.py
```

### 2. Backend

The backend manifest requests administrator privileges because Argus manages processes and reads
hardware sensors. Run the terminal as Administrator if Windows does not elevate it automatically.

```powershell
cd src/backend/Opsis.Backend
dotnet run
```

### 3. Desktop application

```powershell
cd src/frontend/opsis-ui
npm install
npm run tauri dev
```

## Build checks

```powershell
dotnet build src/backend/Opsis.Backend/Opsis.Backend.csproj --no-restore

cd src/frontend/opsis-ui
npm run build
```

## Documentation

- [Architecture](docs/architecture.md)
- [Development guide](docs/development.md)
- [Argus model and policy](docs/argus.md)
- [Testing guide](docs/testing.md)
- [Packaging plan](docs/packaging.md)

## Repository layout

```text
src/
├─ backend/Opsis.Backend/     .NET telemetry, policy, storage, and APIs
├─ frontend/opsis-ui/         React UI and Tauri desktop host
└─ ml/model/                  Argus training, evaluation, artifacts, and live scorer
```
