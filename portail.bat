@echo off
rem Lance le portail du crash-test d'agents IA : http://127.0.0.1:8765
rem   portail.bat        -> installe ce qui manque, construit l'interface si besoin, lance le portail
rem   portail.bat dev    -> mode développement (API + interface Vite à chaud sur http://localhost:5173)
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
  echo Creation de l'environnement Python...
  python -m venv .venv || goto :error
)
.venv\Scripts\python -m pip install -q -r requirements.txt || goto :error
.venv\Scripts\python -m playwright install chromium >nul || goto :error

if not exist "web\node_modules" (
  echo Installation des dependances de l'interface...
  pushd web && call npm install || (popd & goto :error)
  popd
)

if /i "%1"=="dev" (
  start "API du portail" .venv\Scripts\python -m portal --no-browser
  pushd web && call npm run dev
  popd
  goto :eof
)

if not exist "web\dist\index.html" (
  echo Construction de l'interface...
  pushd web && call npm run build || (popd & goto :error)
  popd
)
.venv\Scripts\python -m portal
goto :eof

:error
echo.
echo Echec du lancement. Verifiez Python 3.12+, Node 20+ et l'acces au profil AWS dans config.toml.
exit /b 1
