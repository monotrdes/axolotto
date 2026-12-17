<#
.SYNOPSIS
    Reinicia el ecosistema Axolotto (100% Windows-native, sin WSL).
.DESCRIPTION
    Docker Desktop, PM2 y Foundry (vía Docker) corren nativo en Windows.
    Taskboard NO se reinicia con "axo".

.PARAMETER Target
    "axo" = backend + frontend + DB (default; sin blockchain — modo off-chain)
    "task" = solo taskboard
    "all" = todo incluyendo taskboard
    "frontend" = solo frontend (build + PM2 restart)
.EXAMPLE
    .\reiniciar.ps1 axo
    .\reiniciar.ps1 axo   # después abre http://localhost:3000/play/campaign
    .\reiniciar.ps1 all
#>

param(
    [ValidateSet("axo", "task", "all", "frontend")]
    [string]$Target = "axo"
)

$ErrorActionPreference = "Continue"

function Write-Step {
    param([string]$Message)
    Write-Host $Message -ForegroundColor Cyan
}

function Build-And-RestartFrontend {
    $frontendPath = Join-Path $PSScriptRoot "frontend"
    $nextCli = Join-Path $frontendPath "node_modules\next\dist\bin\next"
    if (-not (Test-Path $nextCli)) {
        Write-Host "  ERROR: No encuentro Next.js en frontend\node_modules." -ForegroundColor Red
        Write-Host "  Instala las dependencias del frontend (npm ci) y vuelve a ejecutar." -ForegroundColor Yellow
        return $false
    }

    $previousApiUrl = $env:NEXT_PUBLIC_API_URL
    $previousDevAuth = $env:NEXT_PUBLIC_CAMPAIGN_DEV_AUTH
    Push-Location $frontendPath
    try {
        # Next incrusta NEXT_PUBLIC_* durante el build. Fuerza API local aunque
        # frontend/.env.local contenga una URL de staging/producción.
        $env:NEXT_PUBLIC_API_URL = "http://localhost:8001/api/v1"
        $env:NEXT_PUBLIC_CAMPAIGN_DEV_AUTH = "true"
        Write-Step "Compilando frontend para API local..."
        $buildResult = & node $nextCli build 2>&1
        $buildResult | Select-Object -Last 20 | ForEach-Object { Write-Host $_ }
        if ($LASTEXITCODE -ne 0) {
            Write-Host "  ERROR: Build fallo (codigo $LASTEXITCODE)" -ForegroundColor Red
            return $false
        }

        if (-not (Get-Command pm2 -ErrorAction SilentlyContinue)) {
            Write-Host "  ERROR: PM2 no esta instalado o no esta en PATH." -ForegroundColor Red
            return $false
        }
        pm2 delete axolotto-frontend 2>$null | Out-Null
        pm2 start ecosystem.config.js --update-env
        if ($LASTEXITCODE -ne 0) {
            Write-Host "  ERROR: PM2 no pudo iniciar el frontend." -ForegroundColor Red
            return $false
        }
        Start-Sleep 2
        $pm2Status = pm2 list 2>&1 | Select-String "axolotto-frontend"
        if ($pm2Status) { Write-Host "  PM2 status: $pm2Status" -ForegroundColor Gray }
        return $true
    }
    finally {
        if ($null -eq $previousApiUrl) {
            Remove-Item Env:NEXT_PUBLIC_API_URL -ErrorAction SilentlyContinue
        } else {
            $env:NEXT_PUBLIC_API_URL = $previousApiUrl
        }
        if ($null -eq $previousDevAuth) {
            Remove-Item Env:NEXT_PUBLIC_CAMPAIGN_DEV_AUTH -ErrorAction SilentlyContinue
        } else {
            $env:NEXT_PUBLIC_CAMPAIGN_DEV_AUTH = $previousDevAuth
        }
        Pop-Location
    }
}

# ── Restart Taskboard ────────────────────────────────────────────────

function Restart-Taskboard {
    Write-Step "Taskboard..."
    $existing = Get-Process python -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -like "*taskboard*" }
    if ($existing) { $existing | Stop-Process -Force }
    $portPid = (Get-NetTCPConnection -LocalPort 8181 -ErrorAction SilentlyContinue).OwningProcess
    foreach ($p in $portPid) { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue }
    Start-Sleep 1
    $scriptPath = Join-Path $PSScriptRoot "tools\taskboard\server.py"
    Start-Process python -ArgumentList $scriptPath -WindowStyle Hidden
    Write-Host "  Taskboard -> http://localhost:8181" -ForegroundColor Green
}

# ── Restart Axolotto Stack ───────────────────────────────────────────
# (anvil y deploy de contratos eliminados 2026-08: el juego corre off-chain)

function Restart-Axo {
    # Verificar que Docker Desktop está corriendo
    $dockerOk = docker info 2>$null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "  ERROR: Docker Desktop no esta corriendo." -ForegroundColor Red
        Write-Host "  Inicia Docker Desktop y vuelve a intentar." -ForegroundColor Yellow
        return
    }

    Write-Step "Base de datos..."
    docker compose up -d db_axolotto
    if ($LASTEXITCODE -ne 0) {
        Write-Host "  ERROR: No se pudo levantar la DB" -ForegroundColor Red
        return
    }

    Start-Sleep 3
    Write-Step "Backend gratuito de campaña (alembic corre solo al arrancar)..."
    docker compose up -d --build backend_axolotto
    if ($LASTEXITCODE -ne 0) {
        Write-Host "  WARNING: No se pudo compilar/reconstruir el backend (sin conexion / proxy Docker?). Intentando iniciar con la imagen local..." -ForegroundColor Yellow
        docker compose up -d --no-build backend_axolotto
        if ($LASTEXITCODE -ne 0) {
            Write-Host "  ERROR: No se pudo levantar el backend" -ForegroundColor Red
            return
        }
    }

    if (-not (Build-And-RestartFrontend)) { return }

    Write-Host ""
    Write-Host "Backend  -> http://localhost:8001" -ForegroundColor Green
    Write-Host "Frontend -> http://localhost:3000/play/campaign" -ForegroundColor Green
    Write-Host "Acceso local -> pulsa 'Entrar en esta computadora'" -ForegroundColor Green
}

# ── Docker health check helper ────────────────────────────────────────

function Test-DockerReady {
    $null = docker info 2>$null
    return ($LASTEXITCODE -eq 0)
}

# ── Restart Frontend Only ─────────────────────────────────────────────

function Restart-Frontend {
    if (Build-And-RestartFrontend) {
        Write-Host "Frontend -> http://localhost:3000/play/campaign" -ForegroundColor Green
    }
}

# ── Main ──────────────────────────────────────────────────────────────

switch ($Target) {
    "task"     { Restart-Taskboard }
    "frontend" { Restart-Frontend }
    "axo"      { Restart-Axo }
    "all"      {
        Restart-Axo
        Write-Host ""
        Restart-Taskboard
    }
}
