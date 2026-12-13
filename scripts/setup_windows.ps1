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
if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
    $gpuInfo = nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader
    Write-Host "[OK] NVIDIA GPU detected: $gpuInfo" -ForegroundColor Green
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
    try {
        npm install
        npx tsc --noEmit
    } finally {
        Pop-Location
    }
}

# 6. Optional Python AI Extras (only needed for cutout.py BiRefNet GPU & faster-whisper)
$venvPy = ".\.venv\Scripts\python.exe"
if ((Test-Path $venvPy) -and (-not $Force)) {
    Write-Host "[OK] Existing RTX Python AI environment preserved (.venv; use -Force to refresh)." -ForegroundColor Green
} else {
    $pythonCmd = $null
    if (Get-Command py -ErrorAction SilentlyContinue) {
        $pythonCmd = "py -3.12"
        try { & py -3.12 --version 2>$null | Out-Null } catch { $pythonCmd = "py -3" }
    } elseif (Get-Command python -ErrorAction SilentlyContinue) {
        $pythonCmd = "python"
    }

    if ($pythonCmd) {
        Write-Host "[OK] Optional Python detected ($pythonCmd)." -ForegroundColor Green
        $installPy = Read-Host "Install optional GPU AI tools (cutout.py BiRefNet & faster-whisper)? [y/N]"
        if ($installPy -match "^[Yy]") {
            if (-not (Test-Path ".venv")) {
                Write-Host "Creating Python virtual environment (.venv)..." -ForegroundColor Cyan
                Invoke-Expression "$pythonCmd -m venv .venv"
            }
            $venvPip = ".\.venv\Scripts\pip.exe"
            & $venvPy -m pip install --upgrade pip
            & $venvPip install -r .\scripts\requirements.txt
            Write-Host "[OK] Optional Python AI environment ready." -ForegroundColor Green
        } else {
            Write-Host "[INFO] Skipped optional Python AI install. Core Rust + Remotion pipeline works without Python!" -ForegroundColor Cyan
        }
    } else {
        Write-Host "[INFO] Python not found. Core Rust engine + Remotion works without Python!" -ForegroundColor Cyan
        Write-Host "       (Install Python 3.12 later only if you want GPU cutout.py or faster-whisper.)" -ForegroundColor Gray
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
