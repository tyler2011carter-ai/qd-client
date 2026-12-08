@echo off
cd /d "%~dp0"
call npm install
call npm run dist
echo.
echo Done. Open the "dist" folder and run the Setup .exe
pause
