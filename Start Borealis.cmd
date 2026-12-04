@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0" || exit /b 1
if not exist "src\server.mjs" (
  echo Extract the entire Project Borealis ZIP before opening this launcher.
  pause
  exit /b 1
)

set "BOREALIS_RUNTIME="
if defined BOREALIS_NODE call :check_node "%BOREALIS_NODE%"
call :check_node "%~dp0runtime\node.exe"
for /f "delims=" %%N in ('where.exe node.exe 2^>nul') do call :check_node "%%N"
if defined ProgramFiles call :check_node "%ProgramFiles%\nodejs\node.exe"
if not defined BOREALIS_RUNTIME for /f "delims=" %%N in ('powershell.exe -NoProfile -Command "Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' -ErrorAction SilentlyContinue | Sort-Object Version -Descending | ForEach-Object { Join-Path $_.InstallLocation 'dependencies\node\bin\node.exe' }"') do call :check_node "%%N"
if not defined BOREALIS_RUNTIME (
  echo Project Borealis needs Node.js 24 or newer.
  echo Install it from https://nodejs.org/ and reopen this launcher.
  if /i not "%~1"=="--check" pause
  exit /b 1
)

if /i "%~1"=="--check" (
  "%BOREALIS_RUNTIME%" --version
  exit /b 0
)

if not exist ".env" (
  powershell.exe -NoProfile -Command "try { $homePage = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:4380/' -TimeoutSec 2; if ($homePage.Content.Contains('<title>Project Borealis</title>')) { exit 0 } } catch {}; exit 1"
  if not errorlevel 1 (
    start "" "http://127.0.0.1:4380/"
    exit /b 0
  )
)

echo Leave this window open while using Project Borealis.
echo Open the local address printed below in your browser.
"%BOREALIS_RUNTIME%" --env-file-if-exists=.env src/server.mjs --open
set "BOREALIS_EXIT=%ERRORLEVEL%"
if not "%BOREALIS_EXIT%"=="0" pause
exit /b %BOREALIS_EXIT%

:check_node
if defined BOREALIS_RUNTIME exit /b 0
if not exist "%~1" exit /b 0
"%~1" -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" >nul 2>&1
if not errorlevel 1 set "BOREALIS_RUNTIME=%~1"
exit /b 0
