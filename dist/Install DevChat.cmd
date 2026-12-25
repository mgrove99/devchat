@echo off
rem DevChat installer launcher — lives at the zip root next to START HERE.html.
rem Runs the real installer inside the devchat\ folder.
title DevChat Installer
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0devchat\install.ps1"
echo.
pause
