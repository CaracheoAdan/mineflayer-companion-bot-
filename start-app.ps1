param(
  [switch]$CreateShortcut
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot

if ($CreateShortcut) {
  $desktop = [Environment]::GetFolderPath('Desktop')
  $lnkPath = Join-Path $desktop 'Minecraft Bot Companion.lnk'
  $shell = New-Object -ComObject WScript.Shell
  $sc = $shell.CreateShortcut($lnkPath)
  $sc.TargetPath = 'powershell.exe'
  $sc.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$root\start-app.ps1`""
  $sc.WorkingDirectory = $root
  $sc.Description = 'Minecraft Bot Companion Launcher'
  $sc.Save()
  Write-Host "[Launcher] Acceso directo creado en: $lnkPath" -ForegroundColor Green
}

$running = $false
try {
  $tcp = New-Object System.Net.Sockets.TcpClient
  $tcp.Connect('127.0.0.1', 3050)
  $tcp.Close()
  $running = $true
} catch {}

if (-not $running) {
  Write-Host '[Launcher] Iniciando Minecraft Bot Companion en http://127.0.0.1:3050 ...' -ForegroundColor Cyan
  Start-Process powershell -ArgumentList "-NoExit -NoProfile -ExecutionPolicy Bypass -Command `"cd '$root'; node '$root\launcher\server.js'`""
  Start-Sleep -Seconds 2
}

Start-Process 'http://127.0.0.1:3050'
