# Preparer la cle : node -e "const d=require('./vendor/licences.json');require('fs').writeFileSync('shots/key.txt',d.licences[0].history[0].key)"
$ErrorActionPreference = 'Stop'
$exe = 'D:\SassOmar locale\release\win-unpacked\SassOmar.exe'
$key = (Get-Content 'D:\SassOmar locale\shots\key.txt' -Raw).Trim()

$p = Start-Process -FilePath $exe -ArgumentList "--activate=`"$key`"" -PassThru
Write-Output "PID: $($p.Id)"
Start-Sleep -Seconds 14
$p.Refresh()
Write-Output "TITRE: $($p.MainWindowTitle)"
Write-Output "VIVANT: $($p.HasExited -eq $false)"

$data = Join-Path $env:ProgramData 'SassOmar'
Write-Output "DOSSIER: $data"
if (Test-Path $data) {
  Get-ChildItem $data | ForEach-Object { "  {0}  {1} octets" -f $_.Name, $_.Length }
} else {
  Write-Output '  ABSENT'
}
$twin = Join-Path $env:APPDATA 'SassOmarTwin'
Write-Output ("MARQUEUR MIROIR: " + (Test-Path $twin))
