# Lanza un equipo coordinado de 3 bots (Minero, Constructor y Guardia) compartiendo waypoints y cofres
# Uso: .\start-team.ps1 [-Count 2|3]
param(
  [int]$Count = 3
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot

# 1. Asegura que ViaProxy esté corriendo en 127.0.0.1:25568
$proxyRunning = $false
try {
  $tcp = New-Object System.Net.Sockets.TcpClient
  $tcp.Connect('127.0.0.1', 25568)
  $tcp.Close()
  $proxyRunning = $true
} catch {}

if (-not $proxyRunning) {
  Write-Host '[Equipo] Iniciando ViaProxy en segundo plano...' -ForegroundColor Cyan
  Start-Process powershell -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$root\start-proxy.ps1`"" -WindowStyle Minimized
  Start-Sleep -Seconds 4
}

$team = @(
  @{ Name = 'GeminiMiner';   Port = '3000'; Role = 'miner' },
  @{ Name = 'GeminiBuilder'; Port = '3001'; Role = 'worker' },
  @{ Name = 'GeminiGuard';   Port = '3002'; Role = 'patrol' }
)

$limit = [Math]::Max(1, [Math]::Min($Count, $team.Count))
for ($i = 0; $i -lt $limit; $i++) {
  $member = $team[$i]
  Write-Host "[Equipo] Lanzando $($member.Name) (rol=$($member.Role), Dashboard http://127.0.0.1:$($member.Port))..." -ForegroundColor Green
  $cmd = "`$env:BOT_USERNAME='$($member.Name)'; `$env:DASHBOARD_PORT='$($member.Port)'; `$env:BOT_ROLE='$($member.Role)'; node `"$root\bot.js`""
  Start-Process powershell -ArgumentList "-NoExit -NoProfile -ExecutionPolicy Bypass -Command $cmd"
  Start-Sleep -Seconds 2
}

Write-Host "[Equipo] ¡$limit bots lanzados y coordinados! Abre sus paneles en puertos 3000..$(3000 + $limit - 1)." -ForegroundColor Yellow
