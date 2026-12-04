# Ejecutar en PowerShell normal (sin permisos de administrador):
# powershell -ExecutionPolicy Bypass -File .\preparar_curso_windows.ps1 -Python -VSCode -OpenCode
# Instala solo los programas indicados. Sin opciones instala los tres.
[CmdletBinding()]
param(
    [switch]$Python,
    [switch]$VSCode,
    [switch]$OpenCode
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

if (-not $IsWindows -and $PSVersionTable.PSEdition -eq 'Core') {
    throw 'Este instalador es solo para Windows.'
}

$winget = Get-Command winget.exe -ErrorAction SilentlyContinue
if (-not $winget) {
    throw 'Falta winget. Instala o actualiza App Installer desde Microsoft Store y vuelve a ejecutar este archivo.'
}

function Install-WingetPackage([string]$Id) {
    Write-Host "`nInstalando $Id..."
    & $winget.Source install --id $Id --exact --source winget --scope user `
        --accept-package-agreements --accept-source-agreements --disable-interactivity
    if ($LASTEXITCODE -ne 0) {
        throw "winget no pudo instalar $Id (codigo $LASTEXITCODE). Revisa el mensaje anterior."
    }
}

if (-not ($Python -or $VSCode -or $OpenCode)) {
    $Python = $true
    $VSCode = $true
    $OpenCode = $true
}

if ($Python) { Install-WingetPackage 'Python.Python.3.14' }
if ($VSCode) { Install-WingetPackage 'Microsoft.VisualStudioCode' }

if ($OpenCode) {
    $architecture = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString()
    switch ($architecture) {
        'X64'   { $archiveName = 'opencode-windows-x64.zip' }
        'Arm64' { $archiveName = 'opencode-windows-arm64.zip' }
        default { throw "OpenCode no tiene descarga preparada para esta arquitectura: $architecture" }
    }

    $downloadUrl = "https://opencode.ai/update/api/latest/cli/opencode/$archiveName"
    $temporary = Join-Path ([System.IO.Path]::GetTempPath()) ("cartografunk-preparacion-" + [guid]::NewGuid().ToString('N'))
    $archive = Join-Path $temporary $archiveName
    $unpacked = Join-Path $temporary 'opencode'
    $destination = Join-Path $env:LOCALAPPDATA 'Cartografunk\bin'

    try {
        New-Item -ItemType Directory -Path $temporary, $unpacked -Force | Out-Null
        Write-Host "`nDescargando OpenCode desde $downloadUrl..."
        Invoke-WebRequest -Uri $downloadUrl -OutFile $archive -MaximumRedirection 5 -UseBasicParsing
        Expand-Archive -LiteralPath $archive -DestinationPath $unpacked -Force
        $binary = Get-ChildItem -LiteralPath $unpacked -Filter opencode.exe -File -Recurse |
            Select-Object -First 1
        if (-not $binary) { throw 'La descarga oficial no contenia opencode.exe.' }

        New-Item -ItemType Directory -Path $destination -Force | Out-Null
        Copy-Item -LiteralPath $binary.FullName -Destination (Join-Path $destination 'opencode.exe') -Force

        $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
        $entries = @($userPath -split ';' | Where-Object { $_ })
        if ($destination -notin $entries) {
            [Environment]::SetEnvironmentVariable('Path', (($entries + $destination) -join ';'), 'User')
        }
        if ($destination -notin @($env:Path -split ';')) { $env:Path += ";$destination" }

        Write-Host "`nOpenCode instalado:"
        & (Join-Path $destination 'opencode.exe') --version
        if ($LASTEXITCODE -ne 0) { throw 'OpenCode se descargo, pero no pudo iniciarse.' }
    }
    finally {
        $safeTempRoot = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath()).TrimEnd('\') + '\'
        $safeTarget = [System.IO.Path]::GetFullPath($temporary)
        if ($safeTarget.StartsWith($safeTempRoot, [StringComparison]::OrdinalIgnoreCase) -and
            (Test-Path -LiteralPath $safeTarget)) {
            Remove-Item -LiteralPath $safeTarget -Recurse -Force
        }
    }
}

Write-Host "`nListo. Cierra y vuelve a abrir PowerShell para usar los programas instalados."
Write-Host 'Crea tu cuenta gratuita de GitHub en https://github.com/signup y verifica tu correo.'
Write-Host 'En OpenCode usa /connect para vincular tu cuenta y /models para elegir un modelo.'
