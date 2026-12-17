param(
    [Parameter(Mandatory = $true)][string]$GodotPath,
    [string]$PythonPath = '',
    [string]$NodePath = ''
)
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if (-not $PythonPath) { $PythonPath = Join-Path $projectRoot '.local\godot-runtime\Scripts\python.exe' }
$clientRoot = Join-Path $projectRoot 'godot-client'
$expectedVersion = (Get-Content -LiteralPath (Join-Path $clientRoot 'toolchain.json') -Raw | ConvertFrom-Json).godot_version
$actualVersion = (& $GodotPath --version | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $actualVersion -ne $expectedVersion) {
    throw "Expected Godot $expectedVersion; got $actualVersion"
}
function Invoke-GodotCheck {
    param([string]$Label, [string[]]$Arguments)
    $resultLines = & $GodotPath @Arguments 2>&1
    if ($LASTEXITCODE -ne 0 -or ($resultLines | Out-String) -match 'SCRIPT ERROR:|(?m)^ERROR:') {
        $resultLines | ForEach-Object { Write-Output $_ }
        throw "Godot check failed: $Label"
    }
    Write-Output "PASS $Label"
    $resultLines | Where-Object { $_ -match '^PASS:|^Campaign contract:' } | ForEach-Object { Write-Output $_ }
}
Invoke-GodotCheck -Label 'import' -Arguments @('--headless', '--path', $clientRoot, '--editor', '--import', '--quit')
if (-not $NodePath) { $NodePath = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe' }
& $NodePath (Join-Path $PSScriptRoot 'export_story.mjs') --check
if ($LASTEXITCODE -ne 0) { throw 'Shared narrative has drifted' }
& $NodePath --test (Join-Path $PSScriptRoot 'tests/story_export.test.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Narrative export tests failed' }
foreach ($testScript in @('contract_test.gd', 'core_transport_test.gd', 'ui_smoke_test.gd', 'ux_flow_test.gd', 'collection_test.gd', 'today_practice_test.gd', 'workshop_test.gd')) {
    Invoke-GodotCheck -Label $testScript -Arguments @('--headless', '--path', $clientRoot, '--script', "tests/$testScript")
}
Push-Location $projectRoot
try {
    & $PythonPath -m pytest tools/godot/tests -q --disable-warnings
    if ($LASTEXITCODE -ne 0) { throw 'Python migration tests failed' }
} finally {
    Pop-Location
}
