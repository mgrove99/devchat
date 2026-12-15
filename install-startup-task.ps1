# Registers a logon Scheduled Task so the bridge starts at boot, no window.
# Principal must be DOMAIN\user (bare usernames fail SID mapping on this box).
# Logs to install-task.log so failures are never invisible.
# Remove later with:  Unregister-ScheduledTask -TaskName DevinVoiceBridge

Start-Transcript -Path (Join-Path $PSScriptRoot 'install-task.log') -Force | Out-Null

$taskName = "DevinVoiceBridge"
$user     = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$pythonw  = "C:\Users\Security\AppData\Local\Programs\Python\Python312\pythonw.exe"
$app      = Join-Path $PSScriptRoot "app.py"

$action   = New-ScheduledTaskAction -Execute $pythonw -Argument "`"$app`"" -WorkingDirectory $PSScriptRoot
$trigger  = New-ScheduledTaskTrigger -AtLogOn -User $user
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
            -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero)

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -User $user `
    -Settings $settings -Description "Devin Voice Bridge on 127.0.0.1:8765" -Force | Out-Null

Get-ScheduledTask -TaskName $taskName | Select-Object TaskName,State | Format-Table
Write-Output "Task '$taskName' registered - starts at next logon."
Write-Output "Start it now with:  Start-ScheduledTask -TaskName $taskName"
Stop-Transcript | Out-Null
