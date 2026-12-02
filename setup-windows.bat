@echo off
setlocal enabledelayedexpansion

echo ============================================================
echo   Mini-NetWeaver ^& SAP GUI ABAP IDE - Windows Setup Check
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH.
    echo.
    echo This project requires Node.js ^>= 22.5.0 ^(built-in node:sqlite; zero npm/pip packages^).
    echo.
    where winget >nul 2>nul
    if not errorlevel 1 (
        echo You can install Node.js LTS now using winget:
        echo   winget install OpenJS.NodeJS.LTS
        echo.
        set /p INSTALL_NOW="Install Node.js LTS with winget now? (Y/N): "
        if /i "!INSTALL_NOW!"=="Y" (
            winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
            echo.
            echo Installation finished. Please close and re-open this window, then run setup-windows.bat again.
            pause
            exit /b 0
        )
    ) else (
        echo Download Node.js LTS from: https://nodejs.org/
    )
    pause
    exit /b 1
)

for /f "delims=" %%v in ('node -v') do set NODE_VER=%%v
echo [OK] Found Node.js %NODE_VER%

node -e "const [maj,min]=process.versions.node.split('.').map(Number); if(maj<22||(maj===22&&min<5)){console.error('[ERROR] Node.js >= 22.5.0 is required (found '+process.versions.node+').'); process.exit(1);} import('node:sqlite').then(()=>console.log('[OK] Built-in node:sqlite verified.')).catch(e=>{console.error('[ERROR] node:sqlite unavailable:', e.message); process.exit(1);});"
if errorlevel 1 (
    echo.
    echo Please upgrade Node.js to LTS 22.5+ from https://nodejs.org/ or run:
    echo   winget upgrade OpenJS.NodeJS.LTS
    pause
    exit /b 1
)

echo.
echo [OK] No external npm or Python packages are required!
echo.
echo Ready to run:
echo   - Double-click start-ide.bat        ^(Classic SAP GUI ABAP IDE on http://localhost:4100^)
echo   - Double-click start-workbench.bat  ^(DDIC/CDS Workbench on http://localhost:3080^)
echo   - Run `npm test` in Command Prompt / PowerShell to run unit tests.
echo.
pause
