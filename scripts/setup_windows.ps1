# Recap Studio v2.3.0 Windows 11 + RTX 3060 (12GB) Setup Script
# Run inside recap-studio root:
#   Set-ExecutionPolicy -Scope Process Bypass
#   .\scripts\setup_windows.ps1 [-Force]

param(
    [switch]$Force
)

$ErrorActionPreference = "Stop"

Write-Host "=== Recap Studio v2.3.0 Environment Setup (Windows 11 + RTX 3060) ===" -ForegroundColor Cyan

# 1. Check Rust Desktop GUI Launcher & Core Engine
$rustGui = ".\bin\recap-studio.exe"
$rustCore = ".\bin\recap-core.exe"
if (Test-Path $rustGui) {
    Write-Host "[OK] Desktop Studio GUI Launcher detected: $rustGui" -ForegroundColor Green
} else {
    Write-Host "[WARN] bin\recap-studio.exe not found." -ForegroundColor Yellow
}
if (Test-Path $rustCore) {
    Write-Host "[OK] Native Rust Engine detected: $rustCore" -ForegroundColor Green
} else {
    Write-Host "[WARN] bin\recap-core.exe not found; Python fallback will be used." -ForegroundColor Yellow
}

# 2. Check Node.js (Required for Remotion)
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "[ERROR] Node.js not found. Please install Node.js 20+ from https://nodejs.org/" -ForegroundColor Red
    exit 1
}
$nodeVer = node -v
Write-Host "[OK] Node.js: $nodeVer" -ForegroundColor Green

# 3. Check FFmpeg
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
    Write-Host "[WARN] FFmpeg not found on PATH." -ForegroundColor Yellow
    Write-Host "       Install FFmpeg for video keyframes, HEIC, and RTX NVENC:" -ForegroundColor Yellow
    Write-Host "       winget install Gyan.FFmpeg" -ForegroundColor White
} else {
    Write-Host "[OK] FFmpeg detected." -ForegroundColor Green
}

# 3b. Check yt-dlp (Optional: YouTube BGM search & audio import)
if ((Test-Path ".\bin\yt-dlp.exe") -or (Get-Command yt-dlp -ErrorAction SilentlyContinue)) {
    Write-Host "[OK] yt-dlp detected (YouTube BGM search & import ready)." -ForegroundColor Green
} else {
    Write-Host "[INFO] yt-dlp not found yet (optional, needed for YouTube BGM)." -ForegroundColor Cyan
    Write-Host "       You can 1-click install it inside the GUI (BGM tab) or run: winget install yt-dlp.yt-dlp" -ForegroundColor Gray
}

# 4. Check NVIDIA GPU (RTX 3060)
$hasNvidiaGpu = $false
if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
    $gpuInfo = (& nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader 2>$null)
    if (($LASTEXITCODE -eq 0) -and $gpuInfo) {
        $hasNvidiaGpu = $true
        Write-Host "[OK] NVIDIA GPU detected: $gpuInfo" -ForegroundColor Green
    } else {
        Write-Host "[WARN] nvidia-smi returned no active GPU. Hardware encoding (--nvenc) will fall back to CPU." -ForegroundColor Yellow
    }
} else {
    Write-Host "[WARN] nvidia-smi not found. Hardware encoding (--nvenc) will fall back to CPU." -ForegroundColor Yellow
}

# 5. Install or Preserve Remotion video-engine Node dependencies
$remotionPkg = ".\video-engine\node_modules\remotion\package.json"
if ((Test-Path $remotionPkg) -and (-not $Force)) {
    Write-Host "[OK] Remotion video-engine dependencies already installed (use -Force to reinstall)." -ForegroundColor Green
} else {
    Write-Host "Installing Remotion video-engine dependencies..." -ForegroundColor Cyan
    Push-Location .\video-engine
    $prevEapNpm = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        & npm install
        if ($LASTEXITCODE -ne 0) {
            throw "npm install failed with exit code $LASTEXITCODE"
        }
        & npx tsc --noEmit
        if ($LASTEXITCODE -ne 0) {
            Write-Host "[WARN] TypeScript check returned exit code $LASTEXITCODE; continuing setup." -ForegroundColor Yellow
        }
    } finally {
        $ErrorActionPreference = $prevEapNpm
        Pop-Location
    }
}

function Resolve-RealPython {
    $candidates = @()
    $pyLauncher = Get-Command py -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($pyLauncher -and ($pyLauncher.Source -notmatch '[\\/]Microsoft[\\/]WindowsApps[\\/]')) {
        foreach ($verFlag in @('-3.12', '-3.11', '-3.10', '-3')) {
            $candidates += [PSCustomObject]@{ Exe = $pyLauncher.Source; Args = @($verFlag) }
        }
    }
    foreach ($name in @('python', 'python3')) {
        $cmds = @(Get-Command $name -All -ErrorAction SilentlyContinue)
        foreach ($cmd in $cmds) {
            if (-not $cmd.Source) { continue }
            if ($cmd.Source -match '[\\/]Microsoft[\\/]WindowsApps[\\/]') { continue }
            $candidates += [PSCustomObject]@{ Exe = $cmd.Source; Args = @() }
        }
    }

    foreach ($cand in $candidates) {
        try {
            $candArgs = @($cand.Args)
            $probeOut = & $cand.Exe @candArgs -c "import sys, venv; print(sys.executable); print(sys.version.split()[0])" 2>$null
            if ($LASTEXITCODE -ne 0) { continue }
            $lines = @($probeOut | Where-Object { $_ -and ($_.ToString().Trim() -ne '') })
            if ($lines.Count -lt 2) { continue }
            $resolvedExe = $lines[0].ToString().Trim()
            $pyVer = $lines[1].ToString().Trim()
            if (-not $resolvedExe) { continue }
            if ($resolvedExe -match '[\\/]Microsoft[\\/]WindowsApps[\\/]') { continue }
            if (Test-Path $resolvedExe) {
                return [PSCustomObject]@{
                    Exe = $resolvedExe
                    Version = $pyVer
                }
            }
        } catch {
            continue
        }
    }
    return $null
}

# 6. Optional Python AI Extras (only needed for cutout.py BiRefNet GPU & faster-whisper)
$venvPy = ".\.venv\Scripts\python.exe"
if ((Test-Path $venvPy) -and (-not $Force)) {
    Write-Host "[OK] Existing RTX Python AI environment preserved (.venv; use -Force to refresh)." -ForegroundColor Green
} else {
    $pyInfo = Resolve-RealPython
    if (-not $pyInfo) {
        Write-Host "[INFO] Real Python 3.10+ not found (Windows Store alias ignored). Core Rust + Remotion works 100% WITHOUT Python!" -ForegroundColor Cyan
        Write-Host "       (Install Python 3.12 from python.org later only if you want GPU cutout.py or faster-whisper.)" -ForegroundColor Gray
    } else {
        Write-Host "[OK] Optional Python detected: $($pyInfo.Version) ($($pyInfo.Exe))." -ForegroundColor Green
        if (-not $hasNvidiaGpu) {
            Write-Host "[INFO] No NVIDIA GPU detected; optional AI tools are not required (press Enter to skip)." -ForegroundColor Cyan
        }
        $installPy = Read-Host "Install optional Python AI tools (cutout.py & faster-whisper)? [y/N]"
        if ($installPy -match "^[Yy]") {
            try {
                if ((Test-Path ".venv") -and (-not (Test-Path $venvPy))) {
                    Remove-Item -Recurse -Force ".venv"
                }
                if (-not (Test-Path $venvPy)) {
                    Write-Host "Creating Python virtual environment (.venv)..." -ForegroundColor Cyan
                    & $pyInfo.Exe -m venv .venv
                    if (($LASTEXITCODE -ne 0) -or (-not (Test-Path $venvPy))) {
                        throw "Failed to create Python virtual environment (.venv)."
                    }
                }
                $prevEap = $ErrorActionPreference
                $ErrorActionPreference = "Continue"
                try {
                    & $venvPy -m pip install --upgrade pip
                    if ($hasNvidiaGpu) {
                        & $venvPy -m pip install -r .\scripts\requirements.txt
                    } else {
                        & $venvPy -m pip install pillow pillow-heif numpy scipy librosa soundfile opencv-python-headless faster-whisper rembg onnxruntime
                    }
                    $pipExit = $LASTEXITCODE
                } finally {
                    $ErrorActionPreference = $prevEap
                }
                if ($pipExit -eq 0) {
                    Write-Host "[OK] Optional Python AI environment ready." -ForegroundColor Green
                } else {
                    Write-Host "[WARN] Optional Python AI package install exited with code $pipExit (skipped cleanly)." -ForegroundColor Yellow
                    Write-Host "       Core Recap Studio (Rust + Remotion) is unaffected and ready to use!" -ForegroundColor Cyan
                }
            } catch {
                Write-Host "[WARN] Optional Python AI setup skipped due to error: $($_.Exception.Message)" -ForegroundColor Yellow
                Write-Host "       Core Recap Studio (Rust + Remotion) is unaffected and ready to use!" -ForegroundColor Cyan
            }
        } else {
            Write-Host "[INFO] Skipped optional Python AI install. Core Rust + Remotion pipeline works without Python!" -ForegroundColor Cyan
        }
    }
}

Write-Host ""
Write-Host "=== Setup Complete! ===" -ForegroundColor Green
Write-Host "Launch Desktop Studio GUI (Recommended):" -ForegroundColor Cyan
Write-Host "  .\bin\recap-studio.exe" -ForegroundColor White
Write-Host ""
Write-Host "Or use CLI / Agent directly:" -ForegroundColor Cyan
Write-Host "  .\bin\recap-core.exe gui"
Write-Host "  .\bin\recap-core.exe demo-assets && .\bin\recap-core.exe render --mode draft"
