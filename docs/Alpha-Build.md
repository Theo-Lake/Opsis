# Alpha build

The Windows alpha is assembled by `scripts/build-alpha.ps1`. Run it from the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build-alpha.ps1
```

The equivalent npm entry point is `npm run build-alpha` from `src/frontend/opsis-ui`.

## Machine prerequisites

Install these once on the build machine:

- .NET 8 SDK
- Python 3.x, then `pip install -r src/ml/model/requirements-alpha.txt`
- Rust toolchain
- Frontend packages with `npm install` in `src/frontend/opsis-ui`

NSIS is fetched automatically by the Tauri bundler.

## Build stages and outputs

The script chains three stages:

1. `dotnet publish` creates a self-contained, single-file Windows backend. Native libraries are included for extraction at runtime.
2. PyInstaller `--onefile` builds the scorer with its model artifacts and retraining scripts.
3. `tauri build` packages both executables as `externalBin` sidecars and produces the NSIS installer.

Generated intermediates stay under the repository-root `build/` directory. The two sidecars are staged in `src/frontend/opsis-ui/src-tauri/binaries/`, where Tauri resolves `externalBin`. Both locations are gitignored. The final installer is copied to `build/Opsis_<version>-setup.exe`.

## Installed runtime

The installed app starts the backend on `localhost:5000` and the scorer on `127.0.0.1:8077`. Both receive `OPSIS_DATA_DIR=%LOCALAPPDATA%\Opsis`. The SQLite database, `features.csv`, and retrained model artifacts live there; bundled model artifacts remain the fallback.

The autostart toggle manages a scheduled task named `Opsis` using `schtasks`. It runs at logon with highest privilege and no UAC prompt. The NSIS uninstall hook removes the task.

## Versioning

For every alpha release, bump the matching `0.1.0-alpha.N` version in:

- `src/frontend/opsis-ui/src-tauri/tauri.conf.json`
- `src/frontend/opsis-ui/src-tauri/Cargo.toml`
- `src/frontend/opsis-ui/package.json`
