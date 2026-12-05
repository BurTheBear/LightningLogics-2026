<#
.SYNOPSIS
    Pyro Watch one-click production launcher (PowerShell 5.1 & PowerShell 7 compatible).

.DESCRIPTION
    Configures D: drive temporary and package caches, validates the Python virtual
    environment, builds frontend/dist when missing (or when -RebuildFrontend is set),
    prints local and LAN URLs for phone/desktop PWA access, and starts FastAPI via Uvicorn.

.PARAMETER Port
    TCP port for Uvicorn. Defaults to PYRO_WATCH_PORT from backend/.env, or 8090.

.PARAMETER BindHost
    Interface address to bind Uvicorn to. Defaults to 0.0.0.0 for LAN access.

.PARAMETER RebuildFrontend
    Forces a clean production rebuild of frontend/dist before starting the server.
#>
[CmdletBinding()]
param(
    [int]$Port = 0,
    [string]$BindHost = "0.0.0.0",
    [switch]$RebuildFrontend
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$ProjectRoot = $PSScriptRoot
$VenvPython = Join-Path $ProjectRoot ".venv\Scripts\python.exe"
$BackendDir = Join-Path $ProjectRoot "backend"
$EnvFile = Join-Path $BackendDir ".env"
$ModelFile = Join-Path $BackendDir "models\PyroBot-Fire-Spotter-YOLO26n.onnx"
$FrontendDir = Join-Path $ProjectRoot "frontend"
$FrontendDistIndex = Join-Path $FrontendDir "dist\index.html"
$FrontendNodeModules = Join-Path $FrontendDir "node_modules"
$FrontendLockFile = Join-Path $FrontendDir "package-lock.json"

function Ensure-Directory {
    param([string]$PathToEnsure)
    if (-not (Test-Path -LiteralPath $PathToEnsure)) {
        New-Item -ItemType Directory -Path $PathToEnsure -Force | Out-Null
    }
}

function Get-ConfiguredPort {
    param(
        [int]$OverridePort,
        [string]$DotEnvPath
    )
    if ($OverridePort -gt 0) {
        return $OverridePort
    }
    if (Test-Path -LiteralPath $DotEnvPath) {
        $lines = Get-Content -LiteralPath $DotEnvPath -ErrorAction SilentlyContinue
        foreach ($line in $lines) {
            if ($line -match '^\s*PYRO_WATCH_PORT\s*=\s*(\d+)\s*$') {
                return [int]$Matches[1]
            }
        }
    }
    if ($env:PYRO_WATCH_PORT -and ($env:PYRO_WATCH_PORT -match '^\d+$')) {
        return [int]$env:PYRO_WATCH_PORT
    }
    return 8090
}

function Get-LanIPv4Addresses {
    $preferred = New-Object System.Collections.Generic.List[string]
    $secondary = New-Object System.Collections.Generic.List[string]

    try {
        $addrs = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop | Where-Object {
            $_.IPAddress -and
            $_.IPAddress -notlike "127.*" -and
            $_.IPAddress -notlike "169.254.*" -and
            $_.PrefixOrigin -ne "WellKnown"
        }

        foreach ($addr in $addrs) {
            $alias = ""
            if ($addr.InterfaceAlias) {
                $alias = [string]$addr.InterfaceAlias
            }
            $isVirtual = ($alias -match '(?i)(vEthernet|WSL|Hyper-V|Docker|VirtualBox|VMware|Loopback|Tailscale|ZeroTier)')
            if ($isVirtual) {
                if (-not $secondary.Contains($addr.IPAddress)) {
                    $secondary.Add($addr.IPAddress)
                }
            }
            else {
                if (-not $preferred.Contains($addr.IPAddress)) {
                    $preferred.Add($addr.IPAddress)
                }
            }
        }
    }
    catch {
        try {
            $hostAddrs = [System.Net.Dns]::GetHostAddresses([System.Net.Dns]::GetHostName())
            foreach ($ip in $hostAddrs) {
                if ($ip.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork) {
                    $ipText = $ip.IPAddressToString
                    if ($ipText -notlike "127.*" -and $ipText -notlike "169.254.*") {
                        if (-not $preferred.Contains($ipText)) {
                            $preferred.Add($ipText)
                        }
                    }
                }
            }
        }
        catch {
            # Fallback handled below when list is empty.
        }
    }

    $result = New-Object System.Collections.Generic.List[string]
    foreach ($ip in $preferred) { $result.Add($ip) }
    foreach ($ip in $secondary) {
        if (-not $result.Contains($ip)) {
            $result.Add($ip)
        }
    }
    return $result.ToArray()
}

# 1. Configure D: drive temp & package caches (keeps C: clean)
$env:TMP = "D:\Temp"
$env:TEMP = "D:\Temp"
$env:PIP_CACHE_DIR = "D:\pyrobot-work\pip-cache"
$env:npm_config_cache = "D:\pyrobot-work\npm-cache"
$env:PYTHONUNBUFFERED = "1"

Ensure-Directory -PathToEnsure $env:TMP
Ensure-Directory -PathToEnsure $env:PIP_CACHE_DIR
Ensure-Directory -PathToEnsure $env:npm_config_cache

# 2. Verify Python virtual environment
if (-not (Test-Path -LiteralPath $VenvPython)) {
    Write-Host ""
    Write-Host "[ERROR] Python virtual environment not found at:" -ForegroundColor Red
    Write-Host "        $VenvPython" -ForegroundColor Red
    Write-Host ""
    Write-Host "Create it from the project root before launching:" -ForegroundColor Yellow
    Write-Host '  python -m venv .venv' -ForegroundColor White
    Write-Host '  .\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt' -ForegroundColor White
    exit 1
}

& $VenvPython -c "import uvicorn, fastapi" 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host "[ERROR] uvicorn or fastapi is missing in .venv." -ForegroundColor Red
    Write-Host 'Run: .\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt' -ForegroundColor Yellow
    exit 1
}

# 3. Resolve effective port
$ResolvedPort = Get-ConfiguredPort -OverridePort $Port -DotEnvPath $EnvFile

# 4. Build frontend/dist if missing or explicitly requested
if ($RebuildFrontend -or -not (Test-Path -LiteralPath $FrontendDistIndex)) {
    Write-Host "[Pyro Watch] Building production PWA bundle (frontend/dist)..." -ForegroundColor Cyan

    $npmCmd = Get-Command npm -ErrorAction SilentlyContinue
    if (-not $npmCmd) {
        Write-Host "[ERROR] npm was not found on PATH. Install Node.js 20+ to build the frontend." -ForegroundColor Red
        exit 1
    }

    Push-Location -LiteralPath $FrontendDir
    try {
        if (-not (Test-Path -LiteralPath $FrontendNodeModules)) {
            if (Test-Path -LiteralPath $FrontendLockFile) {
                Write-Host "[Pyro Watch] Installing frontend dependencies via npm ci..." -ForegroundColor Cyan
                & npm ci
            }
            else {
                Write-Host "[Pyro Watch] Installing frontend dependencies via npm install..." -ForegroundColor Cyan
                & npm install
            }
            if ($LASTEXITCODE -ne 0) {
                Write-Host "[ERROR] Frontend dependency installation failed (exit code $LASTEXITCODE)." -ForegroundColor Red
                exit $LASTEXITCODE
            }
        }

        & npm run build
        if ($LASTEXITCODE -ne 0) {
            Write-Host "[ERROR] Frontend production build failed (exit code $LASTEXITCODE)." -ForegroundColor Red
            exit $LASTEXITCODE
        }
    }
    finally {
        Pop-Location
    }

    if (-not (Test-Path -LiteralPath $FrontendDistIndex)) {
        Write-Host "[ERROR] Build completed without generating $FrontendDistIndex." -ForegroundColor Red
        exit 1
    }
    Write-Host "[Pyro Watch] Frontend build complete." -ForegroundColor Green
}

# 5. Collect LAN URLs and print startup summary
$LanIps = @(Get-LanIPv4Addresses)

Write-Host ""
Write-Host "==================================================================" -ForegroundColor DarkCyan
Write-Host "  PYRO WATCH  |  Production Server & Installable PWA" -ForegroundColor Cyan
Write-Host "==================================================================" -ForegroundColor DarkCyan
Write-Host ("  Local URL      : http://localhost:{0}" -f $ResolvedPort) -ForegroundColor White
if ($LanIps.Length -gt 0) {
    Write-Host ("  LAN / Phone PWA: http://{0}:{1}" -f $LanIps[0], $ResolvedPort) -ForegroundColor Green
    if ($LanIps.Length -gt 1) {
        for ($i = 1; $i -lt $LanIps.Length; $i++) {
            Write-Host ("  Alt LAN URL    : http://{0}:{1}" -f $LanIps[$i], $ResolvedPort) -ForegroundColor Gray
        }
    }
}
else {
    Write-Host ("  LAN / Phone PWA: http://<this-pc-lan-ip>:{0}" -f $ResolvedPort) -ForegroundColor Yellow
}
Write-Host ("  API Docs       : http://localhost:{0}/docs" -f $ResolvedPort) -ForegroundColor Gray
Write-Host ("  Temp / Caches  : TMP={0} | PIP={1}" -f $env:TMP, $env:PIP_CACHE_DIR) -ForegroundColor DarkGray
Write-Host ("  NPM Cache      : {0}" -f $env:npm_config_cache) -ForegroundColor DarkGray

if (-not (Test-Path -LiteralPath $EnvFile)) {
    Write-Host "  Config Note    : backend\.env not found; using built-in defaults (see backend\.env.example)" -ForegroundColor Yellow
}
if (-not (Test-Path -LiteralPath $ModelFile)) {
    Write-Host "  Model Warning  : YOLO26n ONNX model not found at $ModelFile" -ForegroundColor Yellow
}

Write-Host "==================================================================" -ForegroundColor DarkCyan
Write-Host "  Press Ctrl+C to stop Pyro Watch cleanly." -ForegroundColor DarkGray
Write-Host ""

# 6. Start Uvicorn cleanly from the project root
Push-Location -LiteralPath $ProjectRoot
try {
    & $VenvPython -m uvicorn backend.main:app --host $BindHost --port $ResolvedPort
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
