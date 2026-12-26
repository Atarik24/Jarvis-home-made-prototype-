$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Push-Location $root
try {
    & ./.venv/Scripts/python.exe -m pip install -r desktop/requirements.txt
    if ($LASTEXITCODE -ne 0) { throw 'Instalasi dependency desktop gagal.' }
    & ./.venv/Scripts/python.exe desktop/build.py @args
    if ($LASTEXITCODE -ne 0) { throw 'Build desktop gagal.' }
} finally { Pop-Location }
