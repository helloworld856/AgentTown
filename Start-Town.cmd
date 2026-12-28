@echo off
setlocal DisableDelayedExpansion
set "TownCount=0"
set "TownProject="
:folders
if "%~1"=="" goto prepare
if not exist "%~f1\." (
  echo Drop one or more project folders onto Start-Town.cmd.
  pause
  exit /b 1
)
set "TownProject=%~f1"
set /a TownCount+=1 >nul
shift /1
goto folders
:prepare
cd /d "%~dp0"
set "NodeExe="
set "RuntimeBase=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime"
for %%N in (node.exe) do set "NodeExe=%%~$PATH:N"
if defined NodeExe goto run
set "Framework="
if exist "%RuntimeBase%\selected-framework" set /p "Framework=" < "%RuntimeBase%\selected-framework"
if defined Framework if exist "%Framework%\dependencies\node\bin\node.exe" set "NodeExe=%Framework%\dependencies\node\bin\node.exe"
if defined NodeExe goto run
if exist "%RuntimeBase%\dependencies\node\bin\node.exe" set "NodeExe=%RuntimeBase%\dependencies\node\bin\node.exe"
if defined NodeExe goto run
echo Node.js 20 or newer is needed to run AgentTown.
pause
exit /b 1
:run
if %TownCount% GTR 1 goto multiple
if defined TownProject goto project
"%NodeExe%" server.mjs --open
if errorlevel 1 pause
exit /b
:project
"%NodeExe%" server.mjs --open --project "%TownProject%\."
if errorlevel 1 pause
exit /b
:multiple
"%NodeExe%" server.mjs --open -- %*
if errorlevel 1 pause
