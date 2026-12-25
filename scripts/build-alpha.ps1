$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$backendProject = Join-Path $repoRoot "src\backend\Opsis.Backend"
$modelDir = Join-Path $repoRoot "src\ml\model"
$tauriDir = Join-Path $repoRoot "src\frontend\opsis-ui\src-tauri"
$binariesDir = Join-Path $tauriDir "binaries"
$frontendDir = Join-Path $repoRoot "src\frontend\opsis-ui"
$buildDir = Join-Path $repoRoot "build"
$backendPublishDir = Join-Path $buildDir "backend"
$pyinstallerWorkDir = Join-Path $buildDir "pyinstaller"
$scorerDistDir = Join-Path $buildDir "scorer"
$backendSidecar = Join-Path $binariesDir "opsis-backend-x86_64-pc-windows-msvc.exe"

New-Item -ItemType Directory -Force -Path $buildDir, $binariesDir | Out-Null

dotnet publish $backendProject -c Release -r win-x64 --self-contained true `
    -p:PublishSingleFile=true `
    -p:IncludeNativeLibrariesForSelfExtract=true `
    -o $backendPublishDir
if ($LASTEXITCODE -ne 0) { throw "dotnet publish failed" }
Copy-Item -Force `
    (Join-Path $backendPublishDir "Opsis.Backend.exe") `
    $backendSidecar
if ((Get-Item $backendSidecar).Length -le 50MB) {
    throw "Backend sidecar sanity check failed: expected a self-contained executable larger than 50 MB"
}

python -m PyInstaller `
    --noconfirm `
    --clean `
    --onefile `
    --name opsis-scorer `
    --collect-all uvicorn `
    --collect-all sklearn `
    --paths $modelDir `
    --add-data "$modelDir\artifacts;artifacts" `
    --add-data "$modelDir\explore.py;." `
    --add-data "$modelDir\train_model.py;." `
    --add-data "$modelDir\evaluate.py;." `
    --workpath $pyinstallerWorkDir `
    --specpath $buildDir `
    --distpath $scorerDistDir `
    (Join-Path $modelDir "use\run.py")
if ($LASTEXITCODE -ne 0) { throw "PyInstaller failed" }
Copy-Item -Force `
    (Join-Path $scorerDistDir "opsis-scorer.exe") `
    (Join-Path $binariesDir "opsis-scorer-x86_64-pc-windows-msvc.exe")

Push-Location $frontendDir
try {
    npm run tauri build
    if ($LASTEXITCODE -ne 0) { throw "Tauri build failed" }
}
finally {
    Pop-Location
}

$nsisDir = Join-Path $tauriDir "target\release\bundle\nsis"
$installers = @(Get-ChildItem -Path $nsisDir -Filter "Opsis_*-setup.exe" -File)
if ($installers.Count -eq 0) {
    throw "Tauri build did not produce an NSIS installer in $nsisDir"
}
foreach ($installer in $installers) {
    Copy-Item -Force $installer.FullName (Join-Path $buildDir $installer.Name)
}
