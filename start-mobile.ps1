# PostAssist LK - run the Flutter staff app against the backend (one API address for the whole app).
#
#   .\start-mobile.ps1                         phone on USB: 'adb reverse' + http://127.0.0.1:8000
#   .\start-mobile.ps1 -Wifi                   phone on the same Wi-Fi/hotspot: http://<this computer>:8000
#   .\start-mobile.ps1 -Api http://10.0.2.2:8000   any other address (10.0.2.2 = the computer, from the emulator)
#   .\start-mobile.ps1 -Release                build and install a release APK instead of a debug run
#
# The address is compiled in with --dart-define=POSTASSIST_API=...; staff can still change it on the sign-in screen.
param([string]$Api = '', [switch]$Wifi, [switch]$Release, [int]$Port = 8000, [string]$Device = '')
$ErrorActionPreference = 'Stop'
$app = Join-Path $PSScriptRoot 'mobile_app\flutter_app'
$flutter = if (Get-Command flutter -ErrorAction SilentlyContinue) { 'flutter' } else { 'C:\src\flutter\bin\flutter.bat' }
if ($flutter -ne 'flutter' -and -not (Test-Path $flutter)) { throw 'Flutter SDK not found (expected C:\src\flutter) - see Documents\Flutter_Mobile_App_Guide.md' }
# Gradle needs a temp folder without spaces on this machine
if (-not $env:GRADLE_OPTS) { New-Item -ItemType Directory -Force 'C:\src\tmp' | Out-Null; $env:GRADLE_OPTS = '-Djdk.net.unixdomain.tmpdir=C:\src\tmp -Djava.io.tmpdir=C:\src\tmp' }

if (-not $Api) {
    if ($Wifi) {
        # the address of the network adapter that has a default gateway (Wi-Fi / hotspot / LAN), not a virtual one
        $ip = (Get-NetIPConfiguration -ErrorAction SilentlyContinue |
               Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } |
               Select-Object -First 1).IPv4Address.IPAddress
        if (-not $ip) { throw 'No network address found; pass -Api http://<address>:8000' }
        $Api = "http://${ip}:$Port"
    } else {
        $adb = if (Get-Command adb -ErrorAction SilentlyContinue) { 'adb' } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe' }
        & $adb reverse "tcp:$Port" "tcp:$Port" | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "adb reverse failed - connect the phone with USB debugging on, or use -Wifi" }
        $Api = "http://127.0.0.1:$Port"
    }
}
"Mobile app API: $Api"
Push-Location $app
try {
    $define = "--dart-define=POSTASSIST_API=$Api"
    $dev = if ($Device) { @('-d', $Device) } else { @() }
    if ($Release) { & $flutter build apk --release $define; & $flutter install @dev }
    else { & $flutter run @dev $define }
} finally { Pop-Location }
