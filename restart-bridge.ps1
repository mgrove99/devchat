# Restarts the Devin Voice Bridge.
#
# Stop order:
#   1. POST /api/shutdown - HTTP needs no process-kill rights, so it works
#      even when the old instance is owned by SYSTEM or another account.
#   2. Stop-Process on the :8765 owner (same-user case).
#   3. Give up honestly if the port never frees - a false "healthy" report
#      is worse than a clear failure (the new instance can't bind anyway).
#
# Start: `schtasks /Run DevinVoiceBridge` so the bridge ALWAYS comes up as
# the real user (Security), even when the caller is the SYSTEM master
# watchdog - a SYSTEM bridge has no devin CLI credentials (models/send die).
# Direct pythonw launch is a last-resort fallback only.
#
# Safe to run from a bridge turn itself - schedule it delayed so the reply
# can flush first:
#   Start-Process powershell -ArgumentList '-NoProfile','-Command','sleep 8; & "C:\DevChat\restart-bridge.ps1"'
$ErrorActionPreference = 'SilentlyContinue'
$root = $PSScriptRoot
$pythonw = "C:\Users\Security\AppData\Local\Programs\Python\Python312\pythonw.exe"
$app = Join-Path $root 'app.py'
$log = Join-Path $root 'bridge.log'
$taskName = 'DevinVoiceBridge'

function Port-Owner {
    (Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue |
        Select-Object -First 1).OwningProcess
}

$oldPid = Port-Owner
if ($oldPid) {
    try {
        Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8765/api/shutdown' -TimeoutSec 3 | Out-Null
    } catch {}
    foreach ($i in 1..6) {
        Start-Sleep -Seconds 1
        if (-not (Port-Owner)) { break }
    }
    if (Port-Owner) {
        Stop-Process -Id (Port-Owner) -Force
        Start-Sleep -Seconds 2
    }
    if (Port-Owner) {
        Write-Output "Could not stop the old bridge (pid $(Port-Owner) still owns :8765) - run elevated or reboot."
        exit 1
    }
}

$launched = $false
schtasks /Run /TN $taskName 2>$null | Out-Null
if ($LASTEXITCODE -eq 0) { $launched = $true }
if (-not $launched) {
    Start-Process -FilePath $pythonw -ArgumentList "`"$app`"" -WorkingDirectory $root
}

$ok = $false
foreach ($i in 1..15) {
    Start-Sleep -Seconds 1
    try {
        $r = Invoke-RestMethod -Uri 'http://127.0.0.1:8765/api/health' -TimeoutSec 2
        if ($r.ok) { $ok = $true; break }
    } catch {}
}
if ($ok -and $oldPid -and (Port-Owner) -eq $oldPid) {
    Write-Output "Bridge never actually restarted (same pid $oldPid owns :8765)."
    exit 1
}
if ($ok) {
    Write-Output 'Bridge restarted and healthy on :8765'
} else {
    Write-Output "Bridge did not come up on :8765 - check $log"
    exit 1
}
