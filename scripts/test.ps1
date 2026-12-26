$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Push-Location $root
try {
    New-Item -ItemType Directory -Force .test-tmp | Out-Null
    $temp = ".test-tmp/run-$([guid]::NewGuid())"
    & ./.venv/Scripts/python.exe -m pytest -q --basetemp $temp
    if ($LASTEXITCODE -ne 0) { throw 'Test backend gagal.' }
    & npm.cmd test --prefix frontend
    if ($LASTEXITCODE -ne 0) { throw 'Test frontend gagal.' }
    & npm.cmd run build --prefix frontend
    if ($LASTEXITCODE -ne 0) { throw 'Build frontend gagal.' }
} finally { Pop-Location }

