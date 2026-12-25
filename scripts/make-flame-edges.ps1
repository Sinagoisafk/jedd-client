param(
  [string]$In  = "src/renderer/src/assets/wall.png",
  [string]$Out = "src/renderer/src/assets/wall-edges.png"
)
Add-Type -AssemblyName System.Drawing

$src = [System.Drawing.Bitmap]::FromFile((Resolve-Path $In))
$w = $src.Width
$h = $src.Height
$n = $w * $h

$rect = New-Object System.Drawing.Rectangle 0, 0, $w, $h
$data = $src.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$buf = New-Object byte[] ($data.Stride * $h)
[System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $buf, 0, $buf.Length)
$src.UnlockBits($data)
$src.Dispose()

$lum = New-Object float[] $n
$stride = $data.Stride
for ($y = 0; $y -lt $h; $y++) {
  $row = $y * $stride
  for ($x = 0; $x -lt $w; $x++) {
    $i = $row + $x * 4
    $lum[$y * $w + $x] = 0.2126 * $buf[$i + 2] + 0.7152 * $buf[$i + 1] + 0.0722 * $buf[$i]
  }
}

# separable box blur, radius 3 (7 taps) -> smooth base for edge detection
$r = 3
$tmp = New-Object float[] $n
for ($y = 0; $y -lt $h; $y++) {
  $base = $y * $w
  for ($x = 0; $x -lt $w; $x++) {
    $s = 0.0; $c = 0
    for ($k = -$r; $k -le $r; $k++) {
      $xx = $x + $k
      if ($xx -ge 0 -and $xx -lt $w) { $s += $lum[$base + $xx]; $c++ }
    }
    $tmp[$base + $x] = $s / $c
  }
}
$blur = New-Object float[] $n
for ($y = 0; $y -lt $h; $y++) {
  for ($x = 0; $x -lt $w; $x++) {
    $s = 0.0; $c = 0
    for ($k = -$r; $k -le $r; $k++) {
      $yy = $y + $k
      if ($yy -ge 0 -and $yy -lt $h) { $s += $tmp[$yy * $w + $x]; $c++ }
    }
    $blur[$y * $w + $x] = $s / $c
  }
}

# edge = |lum - blur|, boosted; then 1px dilation so it survives downscaling
$raw = New-Object float[] $n
for ($i = 0; $i -lt $n; $i++) {
  $d = [Math]::Abs($lum[$i] - $blur[$i]) / 26.0
  if ($d -gt 1) { $d = 1 }
  $raw[$i] = [Math]::Pow($d, 0.65)
}
$edge = New-Object float[] $n
for ($y = 0; $y -lt $h; $y++) {
  for ($x = 0; $x -lt $w; $x++) {
    $m = 0.0
    for ($dy = -1; $dy -le 1; $dy++) {
      $yy = $y + $dy
      if ($yy -lt 0 -or $yy -ge $h) { continue }
      for ($dx = -1; $dx -le 1; $dx++) {
        $xx = $x + $dx
        if ($xx -lt 0 -or $xx -ge $w) { continue }
        $v = $raw[$yy * $w + $xx]
        if ($v -gt $m) { $m = $v }
      }
    }
    $edge[$y * $w + $x] = $m
  }
}

$dst = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$dd = $dst.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::WriteOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$obuf = New-Object byte[] ($dd.Stride * $h)
for ($y = 0; $y -lt $h; $y++) {
  $row = $y * $dd.Stride
  for ($x = 0; $x -lt $w; $x++) {
    $i = $row + $x * 4
    $a = [byte][Math]::Round($edge[$y * $w + $x] * 255)
    $obuf[$i] = 255      # B
    $obuf[$i + 1] = 255  # G
    $obuf[$i + 2] = 255  # R
    $obuf[$i + 3] = $a   # A
  }
}
[System.Runtime.InteropServices.Marshal]::Copy($obuf, 0, $dd.Scan0, $obuf.Length)
$dst.UnlockBits($dd)
$outPath = Join-Path (Get-Location) $Out
$dst.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
$dst.Dispose()
Write-Output "wrote $outPath ($w x $h)"
