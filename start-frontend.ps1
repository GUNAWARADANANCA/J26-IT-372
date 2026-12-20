# PostAssist LK - start the web app (Vite on port 5173). Requests to /api go to the backend on port 8000.
#
#   .\start-frontend.ps1          https://localhost:5173 (self-signed: lets phones on the Wi-Fi use camera/location)
#   .\start-frontend.ps1 -Http    http://localhost:5173
#   .\start-frontend.ps1 -Api http://192.168.1.20:8000   use a backend on another computer
param([switch]$Http, [string]$Api = '')
$ErrorActionPreference = 'Stop'
$frontend = Join-Path $PSScriptRoot 'frontend'
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw 'Node.js (npm) is not installed' }
Push-Location $frontend
try {
    if (-not (Test-Path 'node_modules')) { npm install }
    if ($Http) { $env:VITE_HTTPS = 'false' }
    if ($Api) { $env:VITE_API_PROXY = $Api }
    $scheme = if ($Http) { 'http' } else { 'https' }
    "Web app: ${scheme}://localhost:5173   (backend: $(if ($Api) { $Api } else { 'http://127.0.0.1:8000' }))"
    npm run dev
} finally { Pop-Location }
