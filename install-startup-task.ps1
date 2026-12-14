# Registers a logon Scheduled Task so the bridge starts at boot, no window.
# Run once as the Security user:   powershell -File install-startup-task.ps1
# Remove later with:               Unregister-ScheduledTask -TaskName DevinVoiceBridge

$taskName = "DevinVoiceBridge"
$pythonw  = "C:\Users\Security\AppData\Local\Programs\Python\Python312\pythonw.exe"
$app      = Join-Path $PSScriptRoot "app.py"

$action  = New-ScheduledTaskAction -Execute $pythonw -Argument "`"$app`"" -WorkingDirectory $PSScriptRoot
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
            -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero)

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger `
    -Settings $settings -Description "Devin Voice Bridge on 127.0.0.1:8765" -Force | Out-Null
Write-Output "Task '$taskName' registered — starts at next logon."
Write-Output "Start it now with:  Start-ScheduledTask -TaskName $taskName"
