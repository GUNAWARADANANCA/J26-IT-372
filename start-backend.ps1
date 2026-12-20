# PostAssist LK - start the backend API (FastAPI on port 8000, all network interfaces).
#
#   .\start-backend.ps1               operational routing (verified connections only)
#   .\start-backend.ps1 -Simulation   demonstration routing over the SIMULATION links
#                                     (Kaduwela -> Central Mail Exchange -> Hokandara), fewest transfers
#
# The database is the one MongoDB in MONGODB_URI in backend\.env (MongoDB Atlas). No local MongoDB is started.
# The web app (start-frontend.ps1) and the mobile app (start-mobile.ps1) both talk to this API.
param([switch]$Simulation, [int]$Port = 8000, [switch]$Reload)
$ErrorActionPreference = 'Stop'
$backend = Join-Path $PSScriptRoot 'backend'
$python = Join-Path $backend '.venv\Scripts\python.exe'
if (-not (Test-Path $python)) { throw "backend\.venv is missing: cd backend; py -3 -m venv .venv; .venv\Scripts\pip install -r requirements.txt" }
if (-not (Test-Path (Join-Path $backend '.env'))) { throw "backend\.env is missing: copy backend\.env.example to backend\.env and set MONGODB_URI" }

if ($Simulation) {
    $env:ROUTING_NETWORK = 'simulation'
    $env:ROUTING_OBJECTIVE = 'fewest_transfers'
    'Routing: SIMULATION network, fewest transfers (demonstration data, not verified postal operations)'
}

# the address of the network adapter that has a default gateway (Wi-Fi / hotspot / LAN), not a virtual one
$ip = (Get-NetIPConfiguration -ErrorAction SilentlyContinue |
       Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } |
       Select-Object -First 1).IPv4Address.IPAddress
"API:        http://localhost:$Port      (docs: http://localhost:$Port/docs)"
if ($ip) { "Mobile app: http://${ip}:$Port   (or http://127.0.0.1:$Port over USB after 'adb reverse')" }
''
$uvicornArgs = @('-m', 'uvicorn', 'regmail.main:app', '--host', '0.0.0.0', '--port', "$Port")
if ($Reload) { $uvicornArgs += '--reload' }
Push-Location $backend
try { & $python @uvicornArgs } finally { Pop-Location }
