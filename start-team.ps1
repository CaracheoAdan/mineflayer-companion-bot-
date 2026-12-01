# Lanza un escuadrón coordinado de 3 bots (Gemini, Atlas, Nova) trabajando en equipo en la misma actividad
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
  @{ Name = 'Gemini'; Port = '3000'; Slot = '0' },
  @{ Name = 'Atlas';  Port = '3001'; Slot = '1' },
  @{ Name = 'Nova';   Port = '3002'; Slot = '2' }
)

$limit = [Math]::Max(1, [Math]::Min($Count, $team.Count))
for ($i = 0; $i -lt $limit; $i++) {
  $member = $team[$i]
  Write-Host "[Equipo] Lanzando $($member.Name) (slot=$($member.Slot), Dashboard http://127.0.0.1:$($member.Port))..." -ForegroundColor Green
  $cmd = "`$env:BOT_USERNAME='$($member.Name)'; `$env:DASHBOARD_PORT='$($member.Port)'; `$env:BOT_SLOT='$($member.Slot)'; `$env:BOT_ROLE=''; node `"$root\bot.js`""
  Start-Process powershell -ArgumentList "-NoExit -NoProfile -ExecutionPolicy Bypass -Command $cmd"
  Start-Sleep -Seconds 2
}

Write-Host "[Equipo] ¡Escuadrón listo ($limit bots)! Háblales a todos con '!comando' o 'equipo ...', o por nombre (Gemini / Atlas / Nova)." -ForegroundColor Yellow
