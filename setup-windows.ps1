$ErrorActionPreference = 'Stop'

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  Mini-NetWeaver & SAP GUI ABAP IDE - Windows Setup Check" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
    Write-Host "[ERROR] Node.js is not installed or not in PATH." -ForegroundColor Red
    Write-Host "This project requires Node.js >= 22.5.0 (built-in node:sqlite; zero npm/pip packages)."
    Write-Host ""
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        $choice = Read-Host "Install Node.js LTS using winget now? (Y/N)"
        if ($choice -match '^[Yy]') {
            winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
            Write-Host "Restart PowerShell and run .\setup-windows.ps1 again." -ForegroundColor Yellow
            exit 0
        }
    } else {
        Write-Host "Download Node.js LTS from https://nodejs.org/" -ForegroundColor Yellow
    }
    exit 1
}

$nodeVer = & node -v
Write-Host "[OK] Found Node.js $nodeVer" -ForegroundColor Green

& node -e "const [maj,min]=process.versions.node.split('.').map(Number); if(maj<22||(maj===22&&min<5)){console.error('[ERROR] Node.js >= 22.5.0 is required.'); process.exit(1);} import('node:sqlite').then(()=>console.log('[OK] Built-in node:sqlite verified.')).catch(e=>{console.error('[ERROR] node:sqlite unavailable:', e.message); process.exit(1);});"
if ($LASTEXITCODE -ne 0) {
    Write-Host "Please upgrade Node.js to >= 22.5.0 (winget upgrade OpenJS.NodeJS.LTS)" -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "[OK] Zero external npm or Python dependencies required." -ForegroundColor Green
Write-Host ""
Write-Host "Ready to run:"
Write-Host "  - .\start-ide.bat        (SAP GUI ABAP IDE on http://localhost:4100)"
Write-Host "  - .\start-workbench.bat  (DDIC/CDS Workbench on http://localhost:3080)"
Write-Host "  - npm test               (Run automated unit tests)"
