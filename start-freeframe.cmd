@echo off
chcp 65001 >nul
cd /d "%~dp0"
title WorkBuddy FreeFrame
echo Starting WorkBuddy FreeFrame (restart WorkBuddy with debugging port 9444)...
echo Keep this window open while using FreeFrame. Press Ctrl+C to stop the host.
echo.
node launch.mjs --restart
echo.
echo Host ended. WorkBuddy stays running with the debugging port.
pause
