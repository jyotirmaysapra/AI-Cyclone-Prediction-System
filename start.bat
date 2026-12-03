@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org & pause & exit /b 1)
echo Open http://localhost:3000 in your browser. Press Ctrl+C to stop.
start "" /b cmd /c "ping -n 3 127.0.0.1 >nul & start http://localhost:3000"
node dist\server.mjs
pause
