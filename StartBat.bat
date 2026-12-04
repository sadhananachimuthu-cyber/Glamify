@echo off
setlocal

set "PROJECT_DIR=%~dp0"

if not exist "%PROJECT_DIR%server\node_modules" (
    echo Server dependencies are missing. Run npm.cmd install in the server folder first.
    pause
    exit /b 1
)

if not exist "%PROJECT_DIR%client\node_modules" (
    echo Client dependencies are missing. Run npm.cmd install in the client folder first.
    pause
    exit /b 1
)

start "GLAMIFY API" /D "%PROJECT_DIR%server" cmd.exe /k "npm.cmd start"
start "GLAMIFY Web" /D "%PROJECT_DIR%client" cmd.exe /k "npm.cmd run dev -- --host 127.0.0.1"

timeout /t 4 /nobreak >nul
start "" "http://localhost:5173"

endlocal
