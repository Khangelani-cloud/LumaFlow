@echo off
cd /d "%~dp0"
if not exist node_modules\electron\dist\electron.exe call npm.cmd ci
if errorlevel 1 goto failed
call npm.cmd start
if not errorlevel 1 exit /b
:failed
pause
