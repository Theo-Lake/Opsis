<div align="center">

<img src="assets/opsis-logo-dark.png" alt="Opsis" width="440" />

### Observe. Analyze. Optimize.

Real-time system telemetry, process management and ML-assisted anomaly detection for Windows 10 and 11.

![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0A66C2?style=flat-square)
![Backend](https://img.shields.io/badge/backend-.NET%208-512BD4?style=flat-square)
![Frontend](https://img.shields.io/badge/frontend-Tauri%20%2B%20React-24C8DB?style=flat-square)
![ML](https://img.shields.io/badge/ML-scikit--learn-F7931E?style=flat-square)

[**Demo**](#demo) · [**Features**](#features) · [**Architecture**](#architecture) · [**Running it**](#running-the-project) · [**Limitations**](#limitations)

</div>

> **Status:** personal project in preview, not actively developed.

## Demo

https://github.com/user-attachments/assets/4a5f5c80-026e-4a58-b19b-4179fde635d7

*Live telemetry, the process tree and Argus anomaly scoring.*

## What is Opsis?

Windows shows *that* something is slow. Opsis aims to show **what changed, when, and whether it is normal for that program.**

It is local-first: telemetry is stored in SQLite on your own machine, with no account and no cloud backend.

## Features

- **Live telemetry:** CPU, RAM and GPU readings from LibreHardwareMonitor, WMI and Windows Performance Counters.
- **Process tree:** processes are grouped under their parent, so a browser with many child processes reads as one entry.
- **Argus:** detects processes behaving unusually compared with their own history, and can act on them.
- **Priorities and modes:** rank the apps that matter to you, and exclude the ones Argus must never touch.
- **Analytics and risk:** stored history, process risk scores, and comparisons with Argus on and off.
- **Two languages:** English and Brazilian Portuguese.

## Argus

Argus is the anomaly-detection engine. It has three parts:

1. **Detector.** An Isolation Forest (scikit-learn) scores every process using eight features, such as its share of system load, how fast its usage is changing, and how far it is from its own usual level. Extra rules catch strong CPU or RAM deviations that the forest can dilute.
2. **Risk evaluator.** A rule-based score for suspicious process characteristics.
3. **Policy engine.** Decides what to do: lower the priority in steps, then suspend. It steps back down as the process recovers. Critical Windows processes and user exclusions are never touched, and killing a process always requires approval.

The key idea is that a program is compared with **its own** normal. A browser using 1 GB of RAM is ordinary, while Notepad using 1 GB is not.

New and recently used apps get extra protection from being suspended. More detail is in [docs/argus.md](docs/argus.md).

## Architecture

Opsis runs as three processes, because hardware access, the interface and machine learning have different needs.

```mermaid
flowchart LR
    subgraph UI["Desktop app"]
        A["React + TypeScript<br/>Tauri shell"]
    end
    subgraph CORE["Backend"]
        B[".NET 8 service"]
        C["LibreHardwareMonitor<br/>WMI · Performance Counters"]
        D[("SQLite")]
    end
    subgraph ML["Argus scorer"]
        E["Python · FastAPI<br/>Isolation Forest"]
    end
    A <-->|"SignalR + HTTP"| B
    B --> C
    B <--> D
    B <-->|"HTTP: snapshot / scores"| E
    D -->|"training data"| E
```

| Decision | Reasoning |
|---|---|
| **SignalR instead of HTTP polling** | The backend pushes telemetry as it is collected, and the interface sends commands back over the same connection. |
| **.NET 8 for collection** | Direct access to WMI, Performance Counters and Windows process APIs. |
| **Tauri instead of Electron** | It uses the system web view rather than bundling a browser, which suits a monitoring tool. |
| **SQLite** | Real queries over historical data with no database server to set up. |
| **Python only for ML** | It runs as a separate process, so a failed model does not stop telemetry. |

## Running the project

**Requirements:** Windows 10 or 11, [Node.js](https://nodejs.org) 20+, [Rust](https://rustup.rs) (stable), the [.NET 8 SDK](https://dotnet.microsoft.com/download) and Python 3.

Start each part in its own terminal.

**1. Argus scorer**

```powershell
cd src/ml
python -m venv .venv-ml
.\.venv-ml\Scripts\Activate.ps1
pip install fastapi uvicorn pandas numpy scikit-learn==1.9.0 joblib
python model/use/run.py
```

**2. Backend** (use an Administrator terminal, as it reads hardware sensors and manages processes)

```powershell
cd src/backend/Opsis.Backend
dotnet run
```

**3. Desktop app**

```powershell
cd src/frontend/opsis-ui
npm install
npm run tauri dev
```

### Building the installer

`scripts/build-alpha.ps1` packages all three parts into one Windows installer. See the [alpha build guide](docs/Alpha-Build.md).

## Documentation

- [Architecture](docs/architecture.md)
- [Development guide](docs/development.md)
- [Argus model and policy](docs/argus.md)
- [Testing guide](docs/testing.md)

## Limitations

- The installer is an alpha build and is not code-signed.
- Disk and network monitoring are not implemented.
- Some GPU and CPU power, voltage and clock readings are unavailable.
- There are no automated tests yet.

## Author

Designed and built by **Theo Scarton Lago**, Software Engineering student at Lancaster University. Contact details are on my [GitHub profile](https://github.com/Theo-Lake).
