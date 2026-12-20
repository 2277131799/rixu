@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if exist "%~dp0runtime\node.exe" (
  "%~dp0runtime\node.exe" "%~dp0start.mjs" %*
  if errorlevel 1 (
    pause
    exit /b 1
  )
  exit /b 0
)
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Node.js 22 or later is required. Install it and reopen this launcher.
  pause
  exit /b 1
)
node "%~dp0start.mjs" %*
if errorlevel 1 (
  pause
  exit /b 1
)
