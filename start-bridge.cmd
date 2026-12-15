@echo off
rem Devin Voice Bridge - silent start (no console window).
rem Uses pythonw so nothing pops up on MyPC.
cd /d "%~dp0"
start "" /b "C:\Users\Security\AppData\Local\Programs\Python\Python312\pythonw.exe" "%~dp0app.py"
