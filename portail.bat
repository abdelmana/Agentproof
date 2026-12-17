@echo off
rem Starts the AI agent crash-test portal: http://127.0.0.1:8765
rem   portail.bat        -> installs what is missing, builds the UI if needed, starts the portal
rem   portail.bat dev    -> development mode (API + hot-reload Vite UI on http://localhost:5173)
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
  echo Creating the Python environment...
  python -m venv .venv || goto :error
)
.venv\Scripts\python -m pip install -q -r requirements.txt || goto :error
.venv\Scripts\python -m playwright install chromium >nul || goto :error

if not exist "web\node_modules" (
  echo Installing the UI dependencies...
  pushd web && call npm install || (popd & goto :error)
  popd
)

if /i "%1"=="dev" (
  start "Portal API" .venv\Scripts\python -m portal --no-browser
  pushd web && call npm run dev
  popd
  goto :eof
)

if not exist "web\dist\index.html" (
  echo Building the UI...
  pushd web && call npm run build || (popd & goto :error)
  popd
)
.venv\Scripts\python -m portal
goto :eof

:error
echo.
echo Start-up failed. Check Python 3.12+, Node 20+ and access to the model provider configured in config.toml.
exit /b 1
