# Starts the API and the web app, each in its own window. The database is MongoDB Atlas (MONGODB_URI in
# backend\.env): nothing local is started for it. Parts that are already running are left alone.
#
#   powershell -ExecutionPolicy Bypass -File backend\tools\start_all.ps1
#   ... -Simulation   demonstration routing over the SIMULATION links (see start-backend.ps1)
#   ... -Bridge       also start the old pull-sketch scale bridge (not needed: firmware 1.1 pushes readings itself)
#
# One part at a time: .\start-backend.ps1, .\start-frontend.ps1, .\start-mobile.ps1 in the repository root.
param([switch]$Simulation, [switch]$Bridge)
$ErrorActionPreference = 'Stop'
$backend = Split-Path -Parent $PSScriptRoot
$frontend = Join-Path (Split-Path -Parent $backend) 'frontend'
$python = Join-Path $backend '.venv\Scripts\python.exe'

function Test-Port([int]$port) {
    $client = New-Object Net.Sockets.TcpClient
    try { $client.Connect('127.0.0.1', $port); return $true } catch { return $false } finally { $client.Close() }
}

function Wait-Port([int]$port, [string]$name) {
    foreach ($i in 1..40) { if (Test-Port $port) { return }; Start-Sleep -Milliseconds 500 }
    throw "$name did not start (port $port) - look at its window for the error"
}

function Start-Window([string]$title, [string]$dir, [string]$command) {
    # -EncodedCommand keeps paths with spaces intact
    $script = "`$Host.UI.RawUI.WindowTitle = '$title'; $command"
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($script))
    Start-Process powershell -WorkingDirectory $dir -ArgumentList '-NoExit', '-EncodedCommand', $encoded
}

if (-not (Test-Path $python)) { throw "backend\.venv is missing - follow Documents\Setup_and_Run_Guide.md section 2 first" }

# 1. API (all interfaces, so the phone app can reach it)
if (Test-Port 8000) {
    'API        already running'
} else {
    $sim = if ($Simulation) { "`$env:ROUTING_NETWORK='simulation'; `$env:ROUTING_OBJECTIVE='fewest_transfers'; " } else { '' }
    Start-Window 'PostAssist - API' $backend "$sim& '$python' -m uvicorn regmail.main:app --host 0.0.0.0 --port 8000"
    Wait-Port 8000 'The API'
    'API        started'
}

# 2. Bridge for a pull-sketch scale (only when asked for: the scale firmware now pushes readings itself)
$deviceUrl = ''
foreach ($line in Get-Content (Join-Path $backend '.env') -ErrorAction SilentlyContinue) {
    if ($line -match '^\s*BRIDGE_DEVICE_URL\s*=\s*(\S+)') { $deviceUrl = $Matches[1] }
}
if (-not $Bridge) {
    'Bridge     not started (the scale pushes its readings; use -Bridge for a pull-sketch board)'
} elseif (-not $deviceUrl) {
    'Bridge     not started (BRIDGE_DEVICE_URL is empty)'
} elseif (Get-CimInstance Win32_Process -Filter "Name = 'python.exe'" | Where-Object { $_.CommandLine -like '*device_bridge.py*' }) {
    'Bridge     already running'
} else {
    Start-Window 'PostAssist - scale bridge' $backend "& '$python' tools\device_bridge.py"
    "Bridge     started for $deviceUrl"
}

# 3. Web app
if (Test-Port 5173) {
    'Web app    already running'
} else {
    Start-Window 'PostAssist - web app' $frontend 'npm run dev'
    Wait-Port 5173 'The web app'
    'Web app    started'
}

''
'Open https://localhost:5173  (counter2 for the counter and the IoT scale page)'
'Stop a part with Ctrl+C in its window. The database is MongoDB Atlas (backend\.env).'
