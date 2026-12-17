param([string]$Python = "", [ValidateSet(8012, 8013)][int]$Port = 8012)
$ErrorActionPreference = "Stop"
if (-not $Python) { $Python = Join-Path $PSScriptRoot "../../.local/godot-runtime/Scripts/python.exe" }
if (-not (Test-Path -LiteralPath $Python)) { throw "Python runtime not found: $Python" }
& $Python (Join-Path $PSScriptRoot "local_campaign_backend.py") --port $Port
exit $LASTEXITCODE
