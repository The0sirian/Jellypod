param([string]$OutDir, [int]$Rate = 44100)
# A short, soft clicker tick: a burst of noise plus a quickly fading tone, about 25 ms long, 16-bit mono.
# Change $Pitch (Hz) or $Decay (higher = shorter) to taste, then run again.
$Pitch = 1900
$Decay = 230
$Samples = [int]($Rate * 0.025)
$rand = New-Object System.Random 7
$stream = New-Object System.IO.MemoryStream
$w = New-Object System.IO.BinaryWriter $stream
$dataBytes = $Samples * 2
$w.Write([System.Text.Encoding]::ASCII.GetBytes('RIFF')); $w.Write([int](36 + $dataBytes))
$w.Write([System.Text.Encoding]::ASCII.GetBytes('WAVE')); $w.Write([System.Text.Encoding]::ASCII.GetBytes('fmt '))
$w.Write([int]16); $w.Write([int16]1); $w.Write([int16]1); $w.Write([int]$Rate); $w.Write([int]($Rate * 2)); $w.Write([int16]2); $w.Write([int16]16)
$w.Write([System.Text.Encoding]::ASCII.GetBytes('data')); $w.Write([int]$dataBytes)
for ($i = 0; $i -lt $Samples; $i++) {
  $t = $i / $Rate
  $envelope = [Math]::Exp(-$t * $Decay)
  $tone = [Math]::Sin(2 * [Math]::PI * $Pitch * $t)
  $noise = ($rand.NextDouble() * 2 - 1) * 0.5
  $value = ($tone * 0.7 + $noise * 0.3) * $envelope * 0.8
  $w.Write([int16]([Math]::Round($value * 32767)))
}
$w.Flush()
[System.IO.File]::WriteAllBytes((Join-Path $OutDir 'click.wav'), $stream.ToArray())
Get-Item (Join-Path $OutDir 'click.wav') | % { "$($_.Name) $($_.Length) bytes" }
