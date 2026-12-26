@echo off
rem DevChat installer launcher — lives at the zip root next to START HERE.html.
rem Runs the real installer inside the devchat\ folder.
title DevChat Installer
rem Strip the "downloaded from the internet" mark (MOTW) off every extracted
rem file — under a RemoteSigned policy it makes even local scripts refuse to
rem run. Bypass below covers the rest; a group-policy AllSigned still wins
rem and there's no legitimate flag around that.
powershell -NoProfile -Command "Get-ChildItem -Recurse '%~dp0devchat' -File | Unblock-File" >nul 2>&1
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0devchat\install.ps1"
echo.
pause
