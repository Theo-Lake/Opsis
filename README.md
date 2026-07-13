# Opsis

A Windows desktop observability and optimization platform. Opsis provides real-time system telemetry, workload-aware process management, anomaly scoring, and ML-assisted lag prediction — built for engineers, not gamers.

**Stack:** React + Tauri (frontend) · C# .NET 8 Worker Service (backend) · SQLite (storage)

---

## Running the project

### Prerequisites

- [Node.js](https://nodejs.org) (v20+)
- [Rust](https://rustup.rs) (stable toolchain)
- [.NET 8 SDK](https://dotnet.microsoft.com/download)

---

### Backend

```bash
cd src/backend
dotnet run --project Opsis.Backend
```

The backend is a .NET Worker Service. It runs continuously, collecting telemetry and exposing data to the frontend.

---

### ML Model - Argus

```bash
cd src/ml/
.venv-ml/Scripts/activate.ps1
cd src/ml/use
python run.py
```

The ML is a Predictive Isolation Forest Model, which uses the stored telemetry data to train itself and make predictions.

---


### Frontend (Tauri desktop app)

```bash
cd src/frontend/opsis-ui
npm install
npm run tauri dev
```

This starts the Vite dev server and launches the Tauri desktop window. Hot-reload is enabled for the React layer.

To build a release binary:

```bash
npm run tauri build
```

The installer will be output to `src-tauri/target/release/bundle/`.
