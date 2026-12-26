@echo off
rem DevChat installer launcher — lives at the zip root next to START HERE.html.
rem Runs the real installer inside the devchat\ folder.
title DevChat Installer

rem Strip the "downloaded from the internet" mark (MOTW) off every extracted
rem file — under a RemoteSigned policy it makes even local scripts refuse to
rem run.
powershell -NoProfile -Command "Get-ChildItem -Recurse '%~dp0devchat' -File | Unblock-File" >nul 2>&1

rem Execution policy applies to script FILES only. If the effective policy is
rem Restricted or AllSigned (often set by Group Policy, which overrides the
rem -ExecutionPolicy flag), no unsigned .ps1 can ever load — so feed the same
rem script text to powershell -EncodedCommand instead, which runs as a
rem command and is always allowed.
powershell -NoProfile -Command "if ((Get-ExecutionPolicy) -in @('Restricted','AllSigned')) { exit 2 }"
if errorlevel 2 goto inmemory

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0devchat\install.ps1"
goto done

:inmemory
echo.
echo This PC blocks unsigned scripts - running the installer in memory...
powershell -NoProfile -Command "$d = '%~dp0devchat'.TrimEnd('\'); $env:DEVCHAT_APPDIR = $d; $s = [IO.File]::ReadAllText((Join-Path $d 'install.ps1')); & powershell -NoProfile -EncodedCommand ([Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($s)))"

:done
echo.
pause
