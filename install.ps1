# DevChat installer — run via "Install DevChat.cmd" at the zip root.
# Flow: Python >=3.10 -> venv+deps -> devin CLI check -> signed-in check ->
#       tunnel choice -> 2 scheduled tasks -> open the /setup wizard.
# Lives INSIDE the devchat\ folder, so $PSScriptRoot is the app dir.

$ErrorActionPreference = "Stop"
# In-memory fallback (signed-script policies): the .cmd feeds this script to
# powershell -EncodedCommand, where $PSScriptRoot is empty and the app dir
# arrives via DEVCHAT_APPDIR instead.
$appDir = $PSScriptRoot
if (-not $appDir) { $appDir = $env:DEVCHAT_APPDIR }
if (-not $appDir) { Write-Host "Cannot locate the devchat app folder." -ForegroundColor Red; exit 1 }
$port   = 8765

function Step($t) { Write-Host "`n=== $t ===" -ForegroundColor Cyan }
function Warn($t) { Write-Host "  ! $t" -ForegroundColor Yellow }
function Ok($t)   { Write-Host "  + $t" -ForegroundColor Green }

Step "Python 3.10+"
$py = $null
foreach ($cand in @(@("py", "-3"), @("python"))) {
    $exe = $cand[0]; $arg = $cand[1]
    try {
        $v = & $exe $arg -c "import sys;print('%d.%d' % sys.version_info[:2])" 2>$null
        if ($LASTEXITCODE -eq 0 -and [version]$v -ge [version]"3.10") {
            $py = if ($arg) { "$exe $arg" } else { $exe }
            $pyExe = $exe; $pyArg = $arg
            Ok "Found $exe ($v)"; break
        }
    } catch {}
}
if (-not $py) {
    Write-Host "Python 3.10 or newer is required. Install it from https://www.python.org/downloads/ and re-run." -ForegroundColor Red
    exit 1
}

Step "Virtual environment + dependencies"
$venvPy  = Join-Path $appDir ".venv\Scripts\python.exe"
$venvPyw = Join-Path $appDir ".venv\Scripts\pythonw.exe"
if (-not (Test-Path $venvPy)) {
    & $pyExe $pyArg -m venv (Join-Path $appDir ".venv")
    if ($LASTEXITCODE -ne 0) { Write-Host "venv creation failed." -ForegroundColor Red; exit 1 }
    Ok "Created .venv"
} else { Ok ".venv already exists" }
& $venvPy -m pip install --quiet --upgrade pip
& $venvPy -m pip install --quiet -r (Join-Path $appDir "requirements.txt")
if ($LASTEXITCODE -ne 0) { Write-Host "pip install failed." -ForegroundColor Red; exit 1 }
Ok "Dependencies installed"

Step "Devin CLI"
$devinExe = (Get-Command devin -ErrorAction SilentlyContinue).Source
if (-not $devinExe) {
    $cand = Join-Path $env:LOCALAPPDATA "Programs\Devin\resources\app\extensions\windsurf\devin\bin\devin.exe"
    if (Test-Path $cand) { $devinExe = $cand }
}
if ($devinExe) { Ok "devin CLI: $devinExe" }
else {
    Warn "devin CLI not found on PATH or in the default install location."
    Warn "Install it with:  irm https://static.devin.ai/cli/setup.ps1 | iex"
    Warn "(not the devin.ai web app — that's the cloud product), or set DEVIN_EXE."
}

Step "Devin sign-in"
$credFile = Join-Path $env:APPDATA "devin\credentials.toml"
if (Test-Path $credFile) { Ok "credentials.toml present" }
else {
    Warn "No devin credentials at $credFile"
    Warn "Run 'devin' once and sign in before using DevChat on your phone."
}

Step "Tunnel"
# Detect what START HERE had them set up: ngrok ready = exe + authtoken
# saved; cloudflared ready = exe installed. Default = the ready one.
$ngrokExe = (Get-Command ngrok -ErrorAction SilentlyContinue).Source
if (-not $ngrokExe -and (Test-Path (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Links\ngrok.exe"))) {
    $ngrokExe = Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Links\ngrok.exe"
}
$ngrokReady = $false
if ($ngrokExe) {
    foreach ($cfg in @("$env:USERPROFILE\.ngrok2\ngrok.yml",
                      (Join-Path $env:LOCALAPPDATA "ngrok\ngrok.yml"))) {
        if ((Test-Path $cfg) -and (Select-String -Path $cfg -Pattern 'authtoken' -Quiet)) {
            $ngrokReady = $true
        }
    }
}
$cfExe = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
if (-not $cfExe -and (Test-Path (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Links\cloudflared.exe"))) {
    $cfExe = Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Links\cloudflared.exe"
}
$default = if ($ngrokReady) { "1" } elseif ($cfExe) { "2" } else { "3" }
$tag1 = if ($ngrokReady) { "(ready)" } elseif ($ngrokExe) { "(installed — needs authtoken)" } else { "(not set up)" }
$tag2 = if ($cfExe) { "(ready)" } else { "(not set up)" }
Write-Host "  How should your phone reach this PC when you're off Wi-Fi?"
Write-Host "    [1] ngrok             (free account, permanent address)  $tag1"
Write-Host "    [2] Cloudflare Tunnel (needs your own domain)            $tag2"
Write-Host "    [3] Skip              (same Wi-Fi only)"
if (-not $ngrokReady -and -not $cfExe) {
    Write-Host "  Neither is set up yet — START HERE.html walks you through it (~5 min)." -ForegroundColor Yellow
    $open = Read-Host "  Open START HERE in your browser? [Y/n]"
    if ($open -notmatch '^n') {
        $guide = Join-Path (Split-Path $appDir) "START HERE.html"
        if (Test-Path $guide) { try { Start-Process $guide } catch {} }
    }
}
$tunnel = $null
while (-not $tunnel) {
    $tunnelChoice = Read-Host "  Choice [$default]"
    $tunnel = switch ($tunnelChoice) {
        ""  { switch ($default) { "1" { "ngrok" } "2" { "cloudflare" } default { "none" } } }
        "1" { "ngrok" }
        "2" { "cloudflare" }
        "3" { "none" }
        default {
            Write-Host "  '$tunnelChoice' isn't a choice — pick 1, 2, or 3." -ForegroundColor Yellow
            $null
        }
    }
}
if ($tunnel -eq "none") {
    Warn "Local-only: your phone can only reach DevChat on the SAME Wi-Fi as this PC."
    # Default bind is 127.0.0.1 — the phone can't reach that even on LAN.
    # A user env var makes the bridge task listen on all interfaces.
    [Environment]::SetEnvironmentVariable("DEVIN_BRIDGE_HOST", "0.0.0.0", "User")
    $env:DEVIN_BRIDGE_HOST = "0.0.0.0"
    $lan = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
            Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' } |
            Select-Object -First 1).IPAddress
    if ($lan) { Write-Host "  On Wi-Fi, open this on your phone: http://${lan}:$port" -ForegroundColor Cyan }
    Warn "To add a tunnel later, re-run Install DevChat.cmd — it won't hurt anything."
}
@{ tunnel = $tunnel } | ConvertTo-Json | Set-Content -Path (Join-Path $appDir "setup.json") -Encoding utf8
Ok "Tunnel: $tunnel"

Step "Scheduled tasks"
$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
            -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero)

function Register-UserTask($name, $exe, $exeArgs, $desc) {
    $action  = New-ScheduledTaskAction -Execute $exe -Argument $exeArgs -WorkingDirectory $appDir
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
    try {
        $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType S4U
        Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger `
            -Principal $principal -Settings $settings -Description $desc -Force -ErrorAction Stop | Out-Null
    } catch {
        Warn "S4U needs admin — $name falls back to Interactive logon."
        Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -User $user `
            -Settings $settings -Description $desc -Force | Out-Null
    }
    Ok "Task '$name' registered (at logon, as $user)"
}

Register-UserTask "DevChatBridge" $venvPyw "`"$(Join-Path $appDir 'app.py')`"" "DevChat bridge on 127.0.0.1:$port"

function Find-Tool($name) {
    $found = (Get-Command $name -ErrorAction SilentlyContinue).Source
    if (-not $found) {
        # winget links land here and current-shell PATH may not have refreshed
        $cand = Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Links\$name.exe"
        if (Test-Path $cand) { $found = $cand }
    }
    return $found
}

function Offer-Winget($name, $wingetId) {
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { return $null }
    $yn = Read-Host "  $name not found — install it with winget? [Y/n]"
    if ($yn -match '^n') { return $null }
    winget install --id $wingetId -e --accept-source-agreements --accept-package-agreements
    # winget updates PATH for future shells, not this one — reload it
    $env:PATH = [Environment]::GetEnvironmentVariable('PATH','Machine') + ';' +
                [Environment]::GetEnvironmentVariable('PATH','User')
    return Find-Tool $name
}

if ($tunnel -eq "ngrok") {
    $ngrok = Find-Tool "ngrok"
    if (-not $ngrok) { $ngrok = Offer-Winget "ngrok" "Ngrok.ngrok" }
    if ($ngrok) {
        # No authtoken = tunnel task dies silently. Check both config
        # locations (v2 ~/.ngrok2, v3 LocalAppData) and offer to set it.
        $hasToken = $false
        foreach ($cfg in @("$env:USERPROFILE\.ngrok2\ngrok.yml",
                          (Join-Path $env:LOCALAPPDATA "ngrok\ngrok.yml"))) {
            if ((Test-Path $cfg) -and (Select-String -Path $cfg -Pattern 'authtoken' -Quiet)) {
                $hasToken = $true
            }
        }
        if (-not $hasToken) {
            # Open the token page in their browser — nobody should have to
            # type a URL out of a console window.
            Write-Host "  ngrok needs an authtoken — opening your Authtoken page in the browser" -ForegroundColor Yellow
            Write-Host "  (sign up/log in if asked, copy the token, paste it below)" -ForegroundColor Yellow
            try { Start-Process "https://dashboard.ngrok.com/get-started/your-authtoken" } catch {}
            $tok = Read-Host "  Paste authtoken (or Enter to set it later)"
            if ($tok.Trim()) {
                & $ngrok config add-authtoken $tok.Trim()
                if ($LASTEXITCODE -eq 0) { Ok "Authtoken saved" } else { Warn "ngrok rejected the token — set it later." }
            } else {
                Warn "No token — the tunnel won't run until: $ngrok config add-authtoken <token>"
            }
        }
        Register-UserTask "DevChatTunnel" $ngrok "http $port" "ngrok tunnel to DevChat bridge"
    } else { Warn "ngrok.exe not on PATH — install it, then register DevChatTunnel manually." }
} elseif ($tunnel -eq "cloudflare") {
    $cf = Find-Tool "cloudflared"
    if (-not $cf) { $cf = Offer-Winget "cloudflared" "Cloudflare.cloudflared" }
    if ($cf) {
        Register-UserTask "DevChatTunnel" $cf "tunnel --url http://127.0.0.1:$port" "Cloudflare tunnel to DevChat bridge"
    } else { Warn "cloudflared not on PATH — install it, then register DevChatTunnel manually." }
}

Step "Always-on (optional)"
$autoLogon = $null
try {
    $autoLogon = (Get-ItemProperty "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon" `
        -Name AutoAdminLogon -ErrorAction Stop).AutoAdminLogon
} catch {}
if ($autoLogon -eq "1") {
    Ok "Automatic login is on — DevChat comes back by itself after a reboot."
} else {
    Warn "Automatic login is OFF. After a reboot or sign-out this PC waits at the"
    Warn "sign-in screen, and DevChat won't answer until you log in yourself."
    Warn "Optional fix: Win+R -> netplwiz -> uncheck 'Users must enter a user name"
    Warn "and password to use this computer' -> confirm your password."
    Warn "Skippable — set it up anytime and re-run this installer to re-check."
}

Step "Start + finish"
Start-ScheduledTask -TaskName "DevChatBridge" -ErrorAction SilentlyContinue
$up = $false
foreach ($i in 1..25) {
    Start-Sleep -Seconds 1
    try {
        if ((Invoke-RestMethod "http://127.0.0.1:$port/api/health" -TimeoutSec 2).ok) { $up = $true; break }
    } catch {}
}
if ($up) {
    Ok "Bridge is up on 127.0.0.1:$port"
} else {
    Warn "Bridge didn't answer after 25s."
    $t = Get-ScheduledTask -TaskName "DevChatBridge" -ErrorAction SilentlyContinue
    if ($t) {
        $info = $t | Get-ScheduledTaskInfo
        $res = "0x{0:X}" -f $info.LastTaskResult
        Warn "Task state: $($t.State) — last run result: $res"
    }
    Warn "Check $(Join-Path $appDir 'bridge.log') for errors, then open http://127.0.0.1:$port/setup once it's up."
}
if ($tunnel -ne "none" -and (Get-ScheduledTask -TaskName "DevChatTunnel" -ErrorAction SilentlyContinue)) {
    Start-ScheduledTask -TaskName "DevChatTunnel" -ErrorAction SilentlyContinue
}
Start-Process "http://127.0.0.1:$port/setup"
Write-Host "`nDone. The setup wizard opened in your browser — pick your tunnel details," -ForegroundColor Green
Write-Host "set basic auth, then open the tunnel URL on your phone and install the PWA.`n" -ForegroundColor Green
