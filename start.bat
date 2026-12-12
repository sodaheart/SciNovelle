@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
title SciNovelle Studio
if not defined PORT set PORT=52188
if not exist ".venv\Scripts\python.exe" (
  python -m venv .venv
  if errorlevel 1 goto fail
)
".venv\Scripts\python.exe" -c "import server" >nul 2>&1
if errorlevel 1 (
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt
  if errorlevel 1 goto fail
)
".venv\Scripts\python.exe" launch.py
if errorlevel 1 goto fail
exit /b
:fail
echo Startup failed. Please check Python 3.12, package sources or port availability.
pause
exit /b 1
