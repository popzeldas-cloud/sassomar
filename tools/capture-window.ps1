param(
  [string]$ExePath,
  [string]$OutPng,
  [int]$WaitSeconds = 9,
  [switch]$Attach,
  [string]$TitleFilter = '*SassOmar*'
)

Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public struct RECT { public int Left, Top, Right, Bottom; }
public class WinCap {
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
}
"@

if ($Attach) {
  Start-Sleep -Seconds 1
  $proc = Get-Process | Where-Object { $_.MainWindowTitle -like $TitleFilter } | Select-Object -First 1
  if (-not $proc) { Write-Output "ECHEC: aucune fenetre $TitleFilter ouverte"; exit 2 }
} else {
  $proc = Start-Process -FilePath $ExePath -PassThru
  Start-Sleep -Seconds $WaitSeconds
  $proc.Refresh()
}
$hwnd = $proc.MainWindowHandle
if ($hwnd -eq [IntPtr]::Zero) {
  $all = Get-Process | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero -and $_.MainWindowTitle -like $TitleFilter }
  if ($all) { $hwnd = $all[0].MainWindowHandle; $proc = $all[0] }
}
if ($hwnd -eq [IntPtr]::Zero) { Write-Output "ECHEC: fenetre introuvable (pid $($proc.Id))"; exit 2 }

[void][WinCap]::SetForegroundWindow($hwnd)
Start-Sleep -Milliseconds 900
$rect = New-Object RECT
[void][WinCap]::GetWindowRect($hwnd, [ref]$rect)
$w = $rect.Right - $rect.Left
$h = $rect.Bottom - $rect.Top
Write-Output ("TITRE: {0}" -f $proc.MainWindowTitle)
Write-Output ("RECT: {0}x{1} @ {2},{3}" -f $w, $h, $rect.Left, $rect.Top)

$bmp = New-Object System.Drawing.Bitmap($w, $h)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($rect.Left, $rect.Top, 0, 0, (New-Object System.Drawing.Size($w, $h)))
$bmp.Save($OutPng, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
Write-Output "PNG: $OutPng"
