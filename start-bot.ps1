$ErrorActionPreference = 'Stop'

$proxyHost = '127.0.0.1'
$proxyPort = 25568
$proxyScript = Join-Path $PSScriptRoot 'start-proxy.ps1'
$botScript = Join-Path $PSScriptRoot 'bot.js'

function Test-TcpPort {
    param([string]$HostName, [int]$Port)
    $client = $null
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $async = $client.BeginConnect($HostName, $Port, $null, $null)
        if ($async.AsyncWaitHandle.WaitOne(300, $false)) {
            $client.EndConnect($async)
            return $true
        }
        return $false
    } catch {
        return $false
    } finally {
        if ($client) { $client.Close() }
    }
}

$proxyProc = $null

try {
    if (Test-TcpPort -HostName $proxyHost -Port $proxyPort) {
        Write-Host "ViaProxy ya está corriendo en ${proxyHost}:${proxyPort}." -ForegroundColor Cyan
    } else {
        Write-Host "Iniciando ViaProxy en segundo plano..." -ForegroundColor Cyan
        $proxyProc = Start-Process -FilePath 'powershell.exe' `
            -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $proxyScript) `
            -WorkingDirectory $PSScriptRoot `
            -WindowStyle Minimized `
            -PassThru

        Write-Host "Esperando a que ViaProxy abra el puerto $proxyPort..." -ForegroundColor Yellow
        $ready = $false
        for ($i = 0; $i -lt 60; $i++) {
            if ($proxyProc.HasExited) {
                Write-Host "ViaProxy se cerró antes de iniciar (código $($proxyProc.ExitCode)). Ejecuta .\start-proxy.ps1 para ver el detalle." -ForegroundColor Red
                exit 1
            }
            if (Test-TcpPort -HostName $proxyHost -Port $proxyPort) {
                $ready = $true
                break
            }
            Start-Sleep -Milliseconds 500
        }

        if (-not $ready) {
            Write-Host "Tiempo de espera agotado esperando a ViaProxy en ${proxyHost}:${proxyPort}." -ForegroundColor Red
            exit 1
        }

        Write-Host "ViaProxy listo en ${proxyHost}:${proxyPort}." -ForegroundColor Green
    }

    Write-Host "Iniciando bot..." -ForegroundColor Green
    & node $botScript
} finally {
    if ($proxyProc -and -not $proxyProc.HasExited) {
        Write-Host "`nCerrando ViaProxy..." -ForegroundColor Yellow
        & taskkill /PID $proxyProc.Id /T /F *> $null
    }
}
