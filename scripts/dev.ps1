$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$python = Join-Path $root '.venv/Scripts/python.exe'
if (-not (Test-Path $python)) { throw 'Jalankan scripts/setup.ps1 terlebih dahulu.' }
Push-Location $root
$server = $null
try {
    $server = Start-Process -FilePath $python -ArgumentList @('-m','uvicorn','app.main:app','--app-dir','backend','--host','127.0.0.1','--port','8000','--no-access-log') -WorkingDirectory $root -WindowStyle Hidden -PassThru
    Write-Host 'Dashboard development http://127.0.0.1:5173'
    & npm.cmd run dev --prefix frontend
} finally {
    if ($server -and -not $server.HasExited) { Stop-Process -Id $server.Id }
    Pop-Location
}

