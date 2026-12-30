@echo off
cd /d "%~dp0"
if not exist node_modules\electron\dist\electron.exe goto install
if exist node_modules\playwright-core\package.json goto start
:install
call npm.cmd ci
if errorlevel 1 goto failed
:start
call npm.cmd start
if not errorlevel 1 exit /b
:failed
pause
