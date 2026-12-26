$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Push-Location $root
try {
    & ./.venv/Scripts/python.exe -c "import sys;sys.path.insert(0,'backend');from app.main import prefs,configured,services;print('Groq configured:',configured('GROQ_API_KEY'));print('Fish configured:',configured('FISH_API_KEY'));print('Gmail:',services.gmail_status());print('Demo:',prefs()['demo'])"
    if ($LASTEXITCODE -ne 0) { throw 'Pemeriksaan konfigurasi gagal.' }
} finally { Pop-Location }

