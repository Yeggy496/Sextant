@echo off
cd /d "%~dp0"
set SEXTANT_PROD_PREVIEW=1
if not exist "apps\desktop\dist\index.html" (
  echo [Sextant] Building desktop app for the first time...
  call npm run build
)
if not exist "apps\desktop\dist-electron\main.cjs" (
  call npm run build
)
start "" "node_modules\electron\dist\electron.exe" "apps\desktop"
