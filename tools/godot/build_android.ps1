param(
    [Parameter(Mandatory = $true)][string]$GodotPath,
    [Parameter(Mandatory = $true)][string]$AndroidSdkPath,
    [Parameter(Mandatory = $true)][string]$JavaSdkPath
)
$ErrorActionPreference = 'Stop'
$clientRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\godot-client')).Path
$expectedVersion = (Get-Content -LiteralPath (Join-Path $clientRoot 'toolchain.json') -Raw | ConvertFrom-Json).godot_version
$actualVersion = (& $GodotPath --version | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $actualVersion -ne $expectedVersion) { throw 'Godot version does not match toolchain.json' }
if (-not (Test-Path -LiteralPath (Join-Path $AndroidSdkPath 'platform-tools\adb.exe'))) { throw 'Android SDK platform-tools missing' }
if (-not (Test-Path -LiteralPath (Join-Path $JavaSdkPath 'bin\java.exe'))) { throw 'Java SDK missing' }
$previousJava = $env:JAVA_HOME
$previousAndroid = $env:ANDROID_HOME
$previousAndroidRoot = $env:ANDROID_SDK_ROOT
try {
    $env:JAVA_HOME = $JavaSdkPath
    $env:ANDROID_HOME = $AndroidSdkPath
    $env:ANDROID_SDK_ROOT = $AndroidSdkPath
    New-Item -ItemType Directory -Path (Join-Path $clientRoot 'builds') -Force | Out-Null
    $resultLines = & $GodotPath --headless --path $clientRoot --export-debug 'Android QA' builds/axolotto-qa.apk 2>&1
    if ($LASTEXITCODE -ne 0 -or ($resultLines | Out-String) -match 'SCRIPT ERROR:|(?m)^ERROR:') {
        $resultLines | ForEach-Object { Write-Output $_ }
        throw 'Android debug export failed'
    }
    $apkFile = Join-Path $clientRoot 'builds\axolotto-qa.apk'
    if (-not (Test-Path -LiteralPath $apkFile)) { throw 'Exporter did not produce APK' }
    [pscustomobject]@{
        Path = $apkFile
        Bytes = (Get-Item -LiteralPath $apkFile).Length
        Sha256 = (Get-FileHash -LiteralPath $apkFile -Algorithm SHA256).Hash
    }
} finally {
    $env:JAVA_HOME = $previousJava
    $env:ANDROID_HOME = $previousAndroid
    $env:ANDROID_SDK_ROOT = $previousAndroidRoot
}
