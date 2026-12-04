param(
  [switch]$CreateShortcut
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$unpackedExe = Join-Path $root 'dist\win-unpacked\Minecraft Bot Companion.exe'
$portableExe = Join-Path $root 'dist\Minecraft Bot Companion 1.0.0.exe'

if ($CreateShortcut) {
  $desktop = [Environment]::GetFolderPath('Desktop')
  $lnkPath = Join-Path $desktop 'Minecraft Bot Companion.lnk'
  $shell = New-Object -ComObject WScript.Shell
  $sc = $shell.CreateShortcut($lnkPath)
  if (Test-Path $unpackedExe) {
    $sc.TargetPath = $unpackedExe
    $sc.WorkingDirectory = (Split-Path $unpackedExe -Parent)
  } elseif (Test-Path $portableExe) {
    $sc.TargetPath = $portableExe
    $sc.WorkingDirectory = (Split-Path $portableExe -Parent)
  } else {
    $sc.TargetPath = 'powershell.exe'
    $sc.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$root\start-app.ps1`""
    $sc.WorkingDirectory = $root
  }
  $sc.Description = 'Minecraft Bot Companion'
  $sc.Save()
  Write-Host "[Launcher] Acceso directo creado en: $lnkPath" -ForegroundColor Green
}

if (Test-Path $unpackedExe) {
  Write-Host "[Launcher] Abriendo aplicación nativa: $unpackedExe" -ForegroundColor Cyan
  Start-Process -FilePath $unpackedExe
} elseif (Test-Path $portableExe) {
  Write-Host "[Launcher] Abriendo aplicación portable: $portableExe" -ForegroundColor Cyan
  Start-Process -FilePath $portableExe
} else {
  Write-Host '[Launcher] Ejecutando ventana nativa Electron...' -ForegroundColor Cyan
  Start-Process -FilePath 'cmd.exe' -ArgumentList "/c cd /d `"$root`" && npx electron ." -WindowStyle Hidden
}
