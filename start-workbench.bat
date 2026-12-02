@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js ^>= 22.5.0 is required. Run setup-windows.bat first.
    pause
    exit /b 1
)

echo Starting Mini-NetWeaver DDIC/CDS Workbench on http://localhost:3080 ...
echo Press Ctrl+C in this window to stop the server.
echo.
start "" http://localhost:3080
node src\server.js
pause
