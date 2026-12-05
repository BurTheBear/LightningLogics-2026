<#
.SYNOPSIS
    Pyro Watch development launcher (PowerShell 5.1 & PowerShell 7 compatible).

.DESCRIPTION
    Starts the FastAPI backend on :8090 (with auto-reload) and the Vite dev server
    on :5173 concurrently, using D: drive temporary and package caches. Stops both
    process trees cleanly on exit or Ctrl+C.

.PARAMETER BackendPort
    TCP port for the FastAPI/Uvicorn backend. Defaults to 8090.

.PARAMETER FrontendPort
    TCP port for the Vite HMR dev server. Defaults to 5173.

.PARAMETER BindHost
    Interface address for both servers. Defaults to 0.0.0.0 for LAN testing.

.PARAMETER NoReload
    Disables Uvicorn --reload for lower CPU overhead during profiling.
#>
[CmdletBinding()]
param(
    [int]$BackendPort = 8090,
    [int]$FrontendPort = 5173,
    [string]$BindHost = "0.0.0.0",
    [switch]$NoReload
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$ProjectRoot = $PSScriptRoot
$VenvPython = Join-Path $ProjectRoot ".venv\Scripts\python.exe"
$FrontendDir = Join-Path $ProjectRoot "frontend"
$FrontendNodeModules = Join-Path $FrontendDir "node_modules"
$FrontendLockFile = Join-Path $FrontendDir "package-lock.json"

function Ensure-Directory {
    param([string]$PathToEnsure)
    if (-not (Test-Path -LiteralPath $PathToEnsure)) {
        New-Item -ItemType Directory -Path $PathToEnsure -Force | Out-Null
    }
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

function Stop-ProcessTree {
    param([int]$ParentPid)
    if ($ParentPid -le 0) {
        return
    }
    try {
        $children = Get-CimInstance -ClassName Win32_Process -Filter ("ParentProcessId = {0}" -f $ParentPid) -ErrorAction SilentlyContinue
        foreach ($child in $children) {
            Stop-ProcessTree -ParentPid ([int]$child.ProcessId)
        }
    }
    catch {
        # Best-effort recursive lookup
    }
    try {
        Stop-Process -Id $ParentPid -Force -ErrorAction SilentlyContinue
    }
    catch {
        # Process may have already exited
    }
}

# 1. Configure D: drive temp & package caches
$env:TMP = "D:\Temp"
$env:TEMP = "D:\Temp"
$env:PIP_CACHE_DIR = "D:\pyrobot-work\pip-cache"
$env:npm_config_cache = "D:\pyrobot-work\npm-cache"
$env:PYTHONUNBUFFERED = "1"

Ensure-Directory -PathToEnsure $env:TMP
Ensure-Directory -PathToEnsure $env:PIP_CACHE_DIR
Ensure-Directory -PathToEnsure $env:npm_config_cache

# 2. Verify Python .venv and npm toolchain
if (-not (Test-Path -LiteralPath $VenvPython)) {
    Write-Host "[ERROR] Python virtual environment not found at: $VenvPython" -ForegroundColor Red
    Write-Host 'Create it first: python -m venv .venv; .\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt' -ForegroundColor Yellow
    exit 1
}

$npmCmd = Get-Command npm -ErrorAction SilentlyContinue
if (-not $npmCmd) {
    Write-Host "[ERROR] npm was not found on PATH. Install Node.js 20+ to run Vite dev server." -ForegroundColor Red
    exit 1
}

if (-not (Test-Path -LiteralPath $FrontendNodeModules)) {
    Write-Host "[Pyro Watch Dev] Installing frontend dependencies into frontend/node_modules..." -ForegroundColor Cyan
    Push-Location -LiteralPath $FrontendDir
    try {
        if (Test-Path -LiteralPath $FrontendLockFile) {
            & npm ci
        }
        else {
            & npm install
        }
        if ($LASTEXITCODE -ne 0) {
            Write-Host "[ERROR] Frontend dependency installation failed (exit code $LASTEXITCODE)." -ForegroundColor Red
            exit $LASTEXITCODE
        }
    }
    finally {
        Pop-Location
    }
}

# 3. Print dev banner
$LanIps = @(Get-LanIPv4Addresses)

Write-Host ""
Write-Host "==================================================================" -ForegroundColor DarkCyan
Write-Host "  PYRO WATCH  |  Development Mode (Backend + Vite HMR)" -ForegroundColor Cyan
Write-Host "==================================================================" -ForegroundColor DarkCyan
Write-Host ("  Vite Dev UI    : http://localhost:{0}" -f $FrontendPort) -ForegroundColor White
if ($LanIps.Length -gt 0) {
    Write-Host ("  LAN Vite UI    : http://{0}:{1}" -f $LanIps[0], $FrontendPort) -ForegroundColor Green
    Write-Host ("  LAN Backend API: http://{0}:{1}" -f $LanIps[0], $BackendPort) -ForegroundColor Gray
}
Write-Host ("  Backend API/WS : http://localhost:{0}  (proxied via Vite /api & /ws)" -f $BackendPort) -ForegroundColor White
Write-Host ("  D: Caches      : TMP={0} | PIP={1}" -f $env:TMP, $env:PIP_CACHE_DIR) -ForegroundColor DarkGray
Write-Host ("  NPM Cache      : {0}" -f $env:npm_config_cache) -ForegroundColor DarkGray
Write-Host "==================================================================" -ForegroundColor DarkCyan
Write-Host "  Press Ctrl+C to stop both backend and Vite dev server." -ForegroundColor DarkGray
Write-Host ""

# 4. Launch backend (:8090) and Vite (:5173) concurrently
$backendArgs = New-Object System.Collections.Generic.List[string]
$backendArgs.Add("-m")
$backendArgs.Add("uvicorn")
$backendArgs.Add("backend.main:app")
$backendArgs.Add("--host")
$backendArgs.Add($BindHost)
$backendArgs.Add("--port")
$backendArgs.Add([string]$BackendPort)
if (-not $NoReload) {
    $backendArgs.Add("--reload")
    $backendArgs.Add("--reload-dir")
    $backendArgs.Add("backend")
}

$frontendCmd = "npm run dev -- --host {0} --port {1}" -f $BindHost, $FrontendPort

$backendProc = $null
$frontendProc = $null

try {
    Write-Host "[Pyro Watch Dev] Starting FastAPI backend on :$BackendPort..." -ForegroundColor Cyan
    $backendProc = Start-Process -FilePath $VenvPython `
        -ArgumentList $backendArgs.ToArray() `
        -WorkingDirectory $ProjectRoot `
        -NoNewWindow `
        -PassThru

    Write-Host "[Pyro Watch Dev] Starting Vite dev server on :$FrontendPort..." -ForegroundColor Cyan
    $frontendProc = Start-Process -FilePath $env:ComSpec `
        -ArgumentList @("/c", $frontendCmd) `
        -WorkingDirectory $FrontendDir `
        -NoNewWindow `
        -PassThru

    while ($true) {
        Start-Sleep -Milliseconds 300
        if ($backendProc.HasExited) {
            Write-Host ("[Pyro Watch Dev] Backend exited with code {0}. Stopping Vite..." -f $backendProc.ExitCode) -ForegroundColor Yellow
            break
        }
        if ($frontendProc.HasExited) {
            Write-Host ("[Pyro Watch Dev] Vite dev server exited with code {0}. Stopping backend..." -f $frontendProc.ExitCode) -ForegroundColor Yellow
            break
        }
    }
}
finally {
    Write-Host ""
    Write-Host "[Pyro Watch Dev] Shutting down backend and frontend processes..." -ForegroundColor Cyan
    if ($frontendProc -and -not $frontendProc.HasExited) {
        Stop-ProcessTree -ParentPid $frontendProc.Id
    }
    if ($backendProc -and -not $backendProc.HasExited) {
        Stop-ProcessTree -ParentPid $backendProc.Id
    }
    Write-Host "[Pyro Watch Dev] Clean shutdown complete." -ForegroundColor Green
}
