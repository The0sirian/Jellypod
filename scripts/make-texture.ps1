# -Block: grain size in tile pixels (2 = each grain is a 2×2 block). -Strength: 1.0 = the "too defined" level.
param([string]$OutDir, [int]$Size = 192, [int]$Seed = 31, [int]$Block = 2, [double]$Strength = 0.4)
# Neutral body grain: each pixel is transparent white (lighter) or transparent black (darker),
# so the same tile works over any body colour. Matches the sample's ~±10 brightness noise.
Add-Type -AssemblyName System.Drawing
$rand = New-Object System.Random $Seed
$bmp = New-Object System.Drawing.Bitmap $Size, $Size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
# One noise value per Block×Block square, so grains are larger and calmer. Size must divide by Block.
for ($by = 0; $by -lt $Size; $by += $Block) {
  for ($bx = 0; $bx -lt $Size; $bx += $Block) {
    # Roughly normal noise (sum of 3 uniforms), range about -1..1.
    $n = ($rand.NextDouble() + $rand.NextDouble() + $rand.NextDouble()) / 1.5 - 1
    # White lightens more per unit of alpha on a dark body than black darkens, so it gets less.
    # At Strength 0.4 a dark body varies about ±10 brightness steps, like the user's sample.
    if ($n -ge 0) { $c = [System.Drawing.Color]::FromArgb([int][Math]::Min(255, [Math]::Abs($n) * 40 * $Strength), 255, 255, 255) }
    else { $c = [System.Drawing.Color]::FromArgb([int][Math]::Min(255, [Math]::Abs($n) * 105 * $Strength), 0, 0, 0) }
    for ($y = $by; $y -lt $by + $Block; $y++) { for ($x = $bx; $x -lt $bx + $Block; $x++) { $bmp.SetPixel($x, $y, $c) } }
  }
}
# Only an @2x file: one tile pixel is 1.5 device pixels on 3x phones, so a 2×2 grain is about 3.
$bmp.Save((Join-Path $OutDir 'body-texture@2x.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Get-ChildItem $OutDir -Filter 'body-texture*' | % { "$($_.Name) $([math]::Round($_.Length/1KB))KB" }
