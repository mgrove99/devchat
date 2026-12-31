# Build the DevChat distribution zip.
# Layout inside the zip:
#   START HERE.html
#   Install DevChat.cmd
#   devchat\            <- the app (this repo's runtime files)
# Output: dist\DevChat.zip  (stage folder is deleted after)

$ErrorActionPreference = "Stop"
$root   = Split-Path -Parent $MyInvocation.MyCommand.Path
$dist   = Join-Path $root "dist"
$stage  = Join-Path $dist "stage"
$appDir = Join-Path $stage "devchat"
# Product version for the zip name — bump when cutting a new release
# (v1.0 tag = "1.0"). Must match the VERSION file, which the phone's
# update check compares against the latest GitHub release tag.
$productVersion = "1.2"
$zip    = Join-Path $dist "DevChat-$productVersion.zip"

if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path $appDir -Force | Out-Null

# Runtime payload — everything the bridge needs, nothing dev-only.
$include = @(
    "app.py", "devin_runner.py", "devin_usage.py", "devportal_feedback.py",
    "state_store.py", "turn_control.py", "install.ps1", "install.sh",
    "requirements.txt", "VERSION",
    "start-bridge.cmd", "start-dev.ps1", "stop-bridge.ps1", "restart-bridge.ps1",
    "install-startup-task.ps1"
)
foreach ($f in $include) {
    Copy-Item (Join-Path $root $f) (Join-Path $appDir $f)
}
Copy-Item (Join-Path $root "static") (Join-Path $appDir "static") -Recurse

# Zip-root files.
Copy-Item (Join-Path $dist "START HERE.html")        (Join-Path $stage "START HERE.html")
# Stamp the version badge in the staged guide (between <!--ver--> markers)
# so the shipped page always shows the zip's own version + build number.
$build = [regex]::Match(
    (Get-Content (Join-Path $root "static\app.js") -Raw),
    'APP_VERSION\s*=\s*"([^"]+)"').Groups[1].Value
$guide = Join-Path $stage "START HERE.html"
$buildTail = ($build -replace '^\S+\s+', '')  # APP_VERSION tail only — "1.2 164" → "164"
(Get-Content $guide -Raw) -replace '(?s)<!--ver-->.*?<!--/ver-->', `
    "<!--ver-->START HERE.html · v$productVersion · build $buildTail<!--/ver-->" `
    -replace '(<span class="a-ver">)v[^<]*(</span>)', "`${1}v$productVersion`${2}" |
    Set-Content $guide -Encoding utf8
Copy-Item (Join-Path $root "static\install-android.jpg") (Join-Path $stage "install-android.jpg")
Copy-Item (Join-Path $dist "Install DevChat.cmd")    (Join-Path $stage "Install DevChat.cmd")
Copy-Item (Join-Path $dist "Install DevChat.command") (Join-Path $stage "Install DevChat.command")

if (Test-Path $zip) { Remove-Item $zip -Force }
# Compress-Archive drops Unix permission bits, which would make the .command
# non-executable on macOS — build the zip with Python so exec bits survive.
$env:DEVCHAT_STAGE = $stage
$env:DEVCHAT_ZIP = $zip
python -c @"
import os, zipfile
stage, zpath = os.environ['DEVCHAT_STAGE'], os.environ['DEVCHAT_ZIP']
with zipfile.ZipFile(zpath, 'w', zipfile.ZIP_DEFLATED) as z:
    for base, _, files in os.walk(stage):
        for f in files:
            p = os.path.join(base, f)
            arc = os.path.relpath(p, stage)
            info = zipfile.ZipInfo.from_file(p, arc)
            if f.lower().endswith(('.command', '.sh')):
                info.external_attr = (0o755 & 0xFFFF) << 16
            else:
                info.external_attr = (0o644 & 0xFFFF) << 16
            with open(p, 'rb') as fh:
                z.writestr(info, fh.read(), zipfile.ZIP_DEFLATED)
"@
if ($LASTEXITCODE -ne 0) { throw "python zip build failed" }
Remove-Item $stage -Recurse -Force

$size = "{0:N0} KB" -f ((Get-Item $zip).Length / 1KB)
Write-Host "Built $zip ($size)" -ForegroundColor Green
