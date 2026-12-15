# Registers a logon Scheduled Task so the bridge starts at boot, no window.
# Principal must be DOMAIN\user (bare usernames fail SID mapping on this box).
# Logs to install-task.log so failures are never invisible.
# Remove later with:  Unregister-ScheduledTask -TaskName DevinVoiceBridge

Start-Transcript -Path (Join-Path $PSScriptRoot 'install-task.log') -Force | Out-Null

$taskName = "DevinVoiceBridge"
$user     = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$pythonw  = "C:\Users\Security\AppData\Local\Programs\Python\Python312\pythonw.exe"
$app      = Join-Path $PSScriptRoot "app.py"

# Prefer S4U: runs as this user even when nobody is logged on, keeps the
# user profile (%APPDATA%\devin credentials), needs no stored password.
# Registering S4U needs admin, so fall back to Interactive - that still
# lets SYSTEM callers (master watchdog) start the bridge AS this user via
# `schtasks /Run` while the user is logged in. A bridge running as SYSTEM
# has no devin auth, so never register a SYSTEM principal.
$action  = New-ScheduledTaskAction -Execute $pythonw -Argument "`"$app`"" -WorkingDirectory $PSScriptRoot
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
            -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero)

$desc = "Devin Voice Bridge on 127.0.0.1:8765"
try {
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType S4U
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal `
        -Settings $settings -Description $desc -Force -ErrorAction Stop | Out-Null
    Write-Output "Registered with S4U logon (runs even when logged off)."
} catch {
    Write-Output "S4U registration needs admin ($($_.Exception.Message)) - falling back to Interactive."
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -User $user `
        -Settings $settings -Description $desc -Force | Out-Null
}

Get-ScheduledTask -TaskName $taskName | Select-Object TaskName,State | Format-Table
(Get-ScheduledTask -TaskName $taskName).Principal | Select-Object UserId,LogonType | Format-Table
Write-Output "Task '$taskName' registered - starts at next logon."
Write-Output "Start it now with:  Start-ScheduledTask -TaskName $taskName"
Stop-Transcript | Out-Null
