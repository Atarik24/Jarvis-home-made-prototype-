$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Push-Location $root
try {
    if (-not (Test-Path '.venv/Scripts/python.exe')) {
        & python -m venv .venv
        if ($LASTEXITCODE -ne 0) { throw 'Pembuatan virtual environment gagal.' }
    }
    & ./.venv/Scripts/python.exe -m pip install -r backend/requirements.lock.txt
    if ($LASTEXITCODE -ne 0) { throw 'Instalasi Python gagal.' }
    & npm.cmd ci --prefix frontend
    if ($LASTEXITCODE -ne 0) { throw 'Instalasi Node gagal.' }
    if (-not (Test-Path '.env')) { Copy-Item '.env.example' '.env' }
    Write-Host 'Setup selesai. Isi kunci lokal di .env lalu jalankan scripts/run.ps1.'
} finally { Pop-Location }

