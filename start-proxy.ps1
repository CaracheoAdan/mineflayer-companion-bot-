$ErrorActionPreference = 'Stop'

$jar = Get-ChildItem -Path $PSScriptRoot -Filter 'ViaProxy*.jar' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $jar) {
    Write-Host "No se encontró ningún archivo ViaProxy*.jar en $PSScriptRoot" -ForegroundColor Red
    Write-Host "Descárgalo desde: https://github.com/ViaVersion/ViaProxy/releases" -ForegroundColor Yellow
    exit 1
}

$javaExe = $null
$javaCmd = Get-Command java -ErrorAction SilentlyContinue
if ($javaCmd) {
    $javaExe = $javaCmd.Source
}

if (-not $javaExe) {
    $searchRoots = @(
        "$env:ProgramFiles\Eclipse Adoptium",
        "$env:ProgramFiles\Java",
        "$env:LOCALAPPDATA\Packages\Microsoft.4297127D64EC6_8wekyb3d8bbwe\LocalCache\Local\runtime",
        "${env:ProgramFiles(x86)}\Minecraft Launcher\runtime",
        "$env:APPDATA\.minecraft\runtime"
    )

    foreach ($root in $searchRoots) {
        if (Test-Path $root) {
            $found = Get-ChildItem -Path $root -Filter 'java.exe' -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($found) {
                $javaExe = $found.FullName
                break
            }
        }
    }
}

if (-not $javaExe) {
    Write-Host "No se encontró java.exe en el equipo." -ForegroundColor Red
    Write-Host "Instala Java 21 con: winget install EclipseAdoptium.Temurin.21.JRE" -ForegroundColor Yellow
    exit 1
}

$envFile = Join-Path $PSScriptRoot '.env'
if (Test-Path $envFile) {
    foreach ($line in Get-Content $envFile) {
        $trimmed = $line.Trim()
        if (-not $trimmed -or $trimmed.StartsWith('#')) { continue }
        $idx = $trimmed.IndexOf('=')
        if ($idx -gt 0) {
            $k = $trimmed.Substring(0, $idx).Trim()
            $v = $trimmed.Substring($idx + 1).Trim().Trim('"').Trim("'")
            if (-not [Environment]::GetEnvironmentVariable($k)) {
                [Environment]::SetEnvironmentVariable($k, $v)
            }
        }
    }
}

$bindAddress = if ($env:PROXY_BIND_ADDRESS) { $env:PROXY_BIND_ADDRESS } else { '127.0.0.1:25568' }
$targetAddress = if ($env:PROXY_TARGET_ADDRESS) { $env:PROXY_TARGET_ADDRESS } else { '127.0.0.1:25565' }
$targetVersion = if ($env:PROXY_TARGET_VERSION) { $env:PROXY_TARGET_VERSION } else { '26.3' }

Write-Host "Usando Java: $javaExe" -ForegroundColor Cyan
Write-Host "Usando ViaProxy: $($jar.Name)" -ForegroundColor Cyan
Write-Host "Iniciando proxy en $bindAddress -> $targetAddress (v$targetVersion)..." -ForegroundColor Green

& $javaExe -jar $jar.FullName cli `
    --bind-address $bindAddress `
    --target-address $targetAddress `
    --target-version $targetVersion `
    --auth-method NONE
