@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js ^>= 22.5.0 is required. Run setup-windows.bat first.
    pause
    exit /b 1
)

echo Starting Classic SAP GUI ABAP ^& ABAP Cloud IDE on http://localhost:4100 ...
echo Press Ctrl+C in this window to stop the server.
echo.
start "" http://localhost:4100
node sap-gui-abap-ide\server.js
pause
