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
# (v1.0 tag = "1.0"). VERSION file stays the app build number.
$productVersion = "1.0"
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
$build = (Get-Content (Join-Path $root "VERSION") -Raw).Trim()
$guide = Join-Path $stage "START HERE.html"
(Get-Content $guide -Raw) -replace '(?s)<!--ver-->.*?<!--/ver-->', `
    "<!--ver-->START HERE.html · v$productVersion · build $build<!--/ver-->" |
    Set-Content $guide -Encoding utf8
Copy-Item (Join-Path $dist "Install DevChat.cmd")    (Join-Path $stage "Install DevChat.cmd")
Copy-Item (Join-Path $dist "Install DevChat.sh")     (Join-Path $stage "Install DevChat.sh")
Copy-Item (Join-Path $dist "Install DevChat.command") (Join-Path $stage "Install DevChat.command")

if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $stage "*") -DestinationPath $zip -Force
Remove-Item $stage -Recurse -Force

$size = "{0:N0} KB" -f ((Get-Item $zip).Length / 1KB)
Write-Host "Built $zip ($size)" -ForegroundColor Green
