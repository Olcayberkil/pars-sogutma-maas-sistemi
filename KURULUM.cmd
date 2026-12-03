@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto node_yok
node scripts/check-node.mjs
if errorlevel 1 goto hata
set NEXT_TELEMETRY_DISABLED=1
echo Bagimliliklar kuruluyor. Ilk kurulumda internet gerekir.
call npx --yes pnpm@11.25.0 install --frozen-lockfile
if errorlevel 1 goto hata
call npx --yes pnpm@11.25.0 run build
if errorlevel 1 goto hata
node scripts/setup.mjs
if errorlevel 1 goto hata
echo Kurulum tamamlandi. BASLAT.cmd dosyasini acabilirsiniz.
pause
exit /b 0
:node_yok
echo Once https://nodejs.org/en/download adresinden Node.js 24 kurun.
pause
exit /b 1
:hata
echo Kurulum tamamlanamadi. Yukaridaki hata mesajini kontrol edin.
pause
exit /b 1
