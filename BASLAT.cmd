@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto node_yok
set NEXT_TELEMETRY_DISABLED=1
node scripts/start.mjs
if errorlevel 1 pause
exit /b
:node_yok
echo Once Node.js 24 kurun ve KURULUM.cmd dosyasini calistirin.
pause
exit /b 1
