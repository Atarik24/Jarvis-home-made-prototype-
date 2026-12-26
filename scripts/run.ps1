$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Push-Location $root
try {
    & npm.cmd run build --prefix frontend
    if ($LASTEXITCODE -ne 0) { throw 'Build frontend gagal.' }
    Write-Host 'Dashboard http://127.0.0.1:8000'
    & ./.venv/Scripts/python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --no-access-log
} finally { Pop-Location }

