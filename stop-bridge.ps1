# Stops the bridge by finding whoever owns port 8765.
$conn = Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($conn) {
    Stop-Process -Id $conn.OwningProcess -Force
    Write-Output "Stopped pid $($conn.OwningProcess) on :8765"
} else {
    Write-Output "Nothing listening on :8765"
}
