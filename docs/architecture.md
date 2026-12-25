# Architecture

This document describes the current development architecture. Packaging is covered separately in
[`packaging.md`](packaging.md).

## Runtime overview

```text
React UI inside the Tauri host
        │
        ├── SignalR: http://localhost:5000/telemetry
        └── HTTP API: http://localhost:5000/api/*
                         │
                    .NET backend
                    ├── telemetry collectors
                    ├── SQLite storage (opsis.db)
                    ├── Argus policy engine
                    └── HTTP: http://127.0.0.1:8077
                                      │
                               Python scorer
                               └── model artifacts
```

## Component ownership

### React and Tauri

The React application owns presentation, navigation, settings controls, notifications, and live
SignalR subscriptions. User settings are stored in the `opsis-settings` localStorage object.
Startup-critical settings are pushed back to the backend after the SignalR connection starts and
again after reconnects.

The Rust Tauri host currently owns the desktop window, system tray, and minimize-to-tray
behaviour. It does not yet start or supervise the backend or scorer.

### .NET backend

The backend owns:

- CPU, RAM, GPU, and process collection;
- the one-second telemetry loop;
- SQLite persistence and database maintenance;
- HTTP endpoints and the `/telemetry` SignalR hub;
- static process-risk analysis;
- action confirmation, policy decisions, and process operations;
- Argus action metrics and history;
- retrain scheduling.

The backend listens on `localhost:5000`. Its `app.manifest` requests administrator privileges.
The SQLite connection is `Data Source=opsis.db`, so the database is created relative to the
backend's working directory.

### Python scorer

The scorer is a FastAPI service on `127.0.0.1:8077`. It loads the persisted detector from
`src/ml/model/artifacts`, accepts a process snapshot at `POST /score`, and returns diagnosis data.
It diagnoses; it never executes process actions.

If the scorer is unavailable, `MlEndpoint` returns an empty diagnosis and waits before retrying.
Telemetry collection and the UI continue, but Argus takes no ML-driven action.

## Data flow

Each backend tick:

1. reads the latest hardware and process telemetry;
2. optionally writes it to SQLite;
3. broadcasts live telemetry over SignalR;
4. when Argus is enabled, sends a snapshot to the scorer off the tick's critical path;
5. rejects a stale result if Argus was turned off or restarted while scoring;
6. sends current results to `PolicyEngine.Evaluate`;
7. broadcasts the Argus scatter data and any activity or managed-process changes.

Only one scoring request is allowed in flight. A slow scorer causes a tick to be skipped rather
than building a queue.

## Important endpoints

| Address | Purpose |
|---|---|
| `http://localhost:5000/telemetry` | SignalR telemetry and settings hub |
| `http://localhost:5000/api/monitoring/state` | Current backend monitoring state |
| `http://localhost:5000/api/argus/activity` | Recent Argus feed |
| `http://localhost:5000/api/argus/managed-processes` | Processes managed by Argus |
| `http://127.0.0.1:8077/score` | Live model scoring |
| `http://127.0.0.1:8077/model-metrics` | Persisted model evaluation |
| `http://127.0.0.1:8077/retrain` | Retrain and hot-reload model |

The backend also exposes telemetry history, Analytics, Risk, database maintenance, and explicit
process-action endpoints under `/api`.

## Failure boundaries

- **Frontend unavailable:** collection, storage, and backend work may continue; confirmation
  requests cannot be answered and eventually expire.
- **Backend unavailable:** the UI keeps retrying SignalR, but receives no telemetry.
- **Scorer unavailable:** the backend degrades to no ML diagnosis and no ML policy action.
- **Database operation active:** collection pauses while coordinated delete, optimization, or
  retraining work holds the exclusive operation boundary.

