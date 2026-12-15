# Restarts the Devin Voice Bridge: kill whoever owns :8765, relaunch via
# pythonw (no window), then wait for /api/health. Safe to run from a bridge
# turn itself — schedule it delayed so the reply can flush first:
#   Start-Process powershell -ArgumentList '-NoProfile','-Command','sleep 8; & "C:\DevChat\restart-bridge.ps1"'
$ErrorActionPreference = 'SilentlyContinue'
$root = $PSScriptRoot
$pythonw = "C:\Users\Security\AppData\Local\Programs\Python\Python312\pythonw.exe"
$app = Join-Path $root 'app.py'
$log = Join-Path $root 'bridge.log'

$conn = Get-NetTCPConnection -LocalPort 8765 -State Listen | Select-Object -First 1
if ($conn) {
    Stop-Process -Id $conn.OwningProcess -Force
    Start-Sleep -Seconds 1
}

Start-Process -FilePath $pythonw -ArgumentList "`"$app`"" -WorkingDirectory $root

$ok = $false
foreach ($i in 1..15) {
    Start-Sleep -Seconds 1
    try {
        $r = Invoke-RestMethod -Uri 'http://127.0.0.1:8765/api/health' -TimeoutSec 2
        if ($r.ok) { $ok = $true; break }
    } catch {}
}
if ($ok) {
    Write-Output 'Bridge restarted and healthy on :8765'
} else {
    Write-Output "Bridge did not come up on :8765 - check $log"
    exit 1
}
