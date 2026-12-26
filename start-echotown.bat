@echo off
setlocal
cd /d "%~dp0"
if not exist "node_modules" (
  echo [EchoTown] Installing dependencies...
  call npm install
  if errorlevel 1 exit /b 1
)
if not exist "dist\index.html" (
  echo [EchoTown] Building the town...
  call npm run build
  if errorlevel 1 exit /b 1
)
echo [EchoTown] Opening http://127.0.0.1:8787
start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process 'http://127.0.0.1:8787'"
call npm start
endlocal
