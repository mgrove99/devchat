# Regenerates the PWA icons (dark tile + blue mic). Safe to re-run.
Add-Type -AssemblyName System.Drawing

function Make-Icon($size, $path) {
    $bmp = New-Object System.Drawing.Bitmap $size, $size
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $bg = [System.Drawing.Color]::FromArgb(11, 15, 23)
    $ac = [System.Drawing.Color]::FromArgb(79, 157, 255)
    $g.Clear($bg)
    $pen = New-Object System.Drawing.Pen $ac, ($size / 12)
    $brush = New-Object System.Drawing.SolidBrush $ac
    # mic body (pill)
    $w = $size * 0.26; $h = $size * 0.42; $x = ($size - $w) / 2; $y = $size * 0.12
    $g.FillEllipse($brush, $x, $y, $w, $h)
    # holder arc
    $rect = New-Object System.Drawing.RectangleF ([float]($size * 0.24)), ([float]($size * 0.22)), ([float]($size * 0.52)), ([float]($size * 0.52))
    $g.DrawArc($pen, $rect, 15, 150)
    # stem + base
    $cx = $size / 2
    $g.DrawLine($pen, $cx, $size * 0.74, $cx, $size * 0.86)
    $g.DrawLine($pen, $size * 0.36, $size * 0.86, $size * 0.64, $size * 0.86)
    $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
    Write-Output "wrote $path"
}

$dir = Join-Path $PSScriptRoot 'static'
Make-Icon 512 (Join-Path $dir 'icon-512.png')
Make-Icon 192 (Join-Path $dir 'icon-192.png')
