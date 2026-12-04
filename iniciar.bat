@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Instala Node.js desde https://nodejs.org & pause & exit /b 1)
if not exist node_modules call npm install --omit=dev
start "" cmd /c "timeout /t 2 >nul & start http://localhost:8777/control.html"
node server.js
pause
