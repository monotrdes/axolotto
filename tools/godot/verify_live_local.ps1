param(
    [Parameter(Mandatory = $true)][string]$GodotPath,
    [string]$PythonPath,
    [ValidateSet('tests/live_local_test.gd', 'tests/live_ux_test.gd')][string]$TestScript = 'tests/live_local_test.gd'
)
$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if (-not $PythonPath) { $PythonPath = Join-Path $repoRoot '.local\godot-runtime\Scripts\python.exe' }
if (-not (Test-Path -LiteralPath $PythonPath)) { throw 'Local development Python runtime missing' }
if (Get-NetTCPConnection -LocalPort 8013 -State Listen -ErrorAction SilentlyContinue) { throw 'Test port 8013 is already in use; existing processes will not be stopped' }
$testName = 'native-e2e-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
$dbFile = Join-Path $repoRoot ('.local\' + $testName + '.db')
$stdoutFile = Join-Path $repoRoot ('.local\' + $testName + '.stdout.log')
$stderrFile = Join-Path $repoRoot ('.local\' + $testName + '.stderr.log')
$backendFile = Join-Path $PSScriptRoot 'local_campaign_backend.py'
$process = Start-Process -FilePath $PythonPath -ArgumentList @($backendFile, '--database', $dbFile, '--port', '8013') -WorkingDirectory $repoRoot -WindowStyle Hidden -RedirectStandardOutput $stdoutFile -RedirectStandardError $stderrFile -PassThru
try {
    $ready = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        if ($process.HasExited) { throw 'Isolated test backend exited before becoming ready' }
        try {
            $status = Invoke-RestMethod -Uri 'http://127.0.0.1:8013/api/v1/local/status' -TimeoutSec 1
            if ($status.local_development -and $status.database -eq 'sqlite') { $ready = $true; break }
        } catch { Start-Sleep -Milliseconds 200 }
    }
    if (-not $ready) { throw 'Test backend readiness timeout' }
    $outputLines = & $GodotPath --headless --path (Join-Path $repoRoot 'godot-client') --script $TestScript 2>&1
    if ($LASTEXITCODE -ne 0 -or ($outputLines | Out-String) -match 'SCRIPT ERROR:|(?m)^ERROR:') {
        $outputLines | ForEach-Object { Write-Output $_ }
        Get-Content -LiteralPath $stderrFile -Tail 20
        throw 'Native HTTP integration failed'
    }
    $outputLines | Where-Object { $_ -match '^PASS:' } | ForEach-Object { Write-Output $_ }
    Write-Output "Persistent test database retained: $dbFile"
} finally {
    if (-not $process.HasExited) { Stop-Process -Id $process.Id }
}
