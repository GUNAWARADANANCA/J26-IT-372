# PostAssist LK - check the whole workflow: every login and every process, step by step.
#
#   .\check-workflow.ps1              run every step (about a minute); report in Documents\Workflow_Check_Report.md
#   .\check-workflow.ps1 -Serve       ...then keep that test system running on port 8010 to click through every login:
#                                     in a second window run  .\start-frontend.ps1 -Http -Api http://127.0.0.1:8010
#
# It uses a throw-away local database (the portable MongoDB in %USERPROFILE%\PostAssist), never MongoDB Atlas,
# and deletes it when it finishes. Exit code 0 = every step passed.
param([switch]$Serve, [int]$Port = 8010)
$ErrorActionPreference = 'Stop'
$python = Join-Path $PSScriptRoot 'backend\.venv\Scripts\python.exe'
if (-not (Test-Path $python)) { throw 'backend\.venv is missing - create it first (see README, Getting started)' }
$checkArgs = @('-X', 'utf8', (Join-Path $PSScriptRoot 'backend\tools\workflow_check.py'))
if ($Serve) { $checkArgs += @('--serve', "$Port") }
& $python @checkArgs
exit $LASTEXITCODE
