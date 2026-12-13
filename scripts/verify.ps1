#requires -Version 7
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path -Parent $PSScriptRoot

function Invoke-Step {
    param([string]$Name, [scriptblock]$Command)
    Write-Host "== $Name"
    & $Command
    if ($LASTEXITCODE -ne 0) { throw "$Name failed with exit code $LASTEXITCODE." }
}

Push-Location $root
try {
    $artifacts = Join-Path $root 'artifacts'
    $evidence = Join-Path $artifacts 'verification.json'
    if (Test-Path -LiteralPath $evidence) { Remove-Item -LiteralPath $evidence }
    $env:THEWRITER_HEADLESS = '1'
    $env:PW_RUNNER_DEBUG = '1'
    $env:THEWRITER_USER_DATA = Join-Path ([IO.Path]::GetTempPath()) ('thewriter-verify-' + [Guid]::NewGuid().ToString('N'))

    Invoke-Step 'Locked install' { npm ci --no-audit --no-fund }
    Invoke-Step 'Electron runtime' { node node_modules/electron/install.js }
    Invoke-Step 'Type check' { npm run typecheck }
    Invoke-Step 'Unit tests' { npm test }
    Invoke-Step 'End-to-end test' { npm run test:e2e }

    $dist = Join-Path $root 'dist'
    if (Test-Path -LiteralPath $dist) { Remove-Item -LiteralPath $dist -Recurse -Force }
    Invoke-Step 'Package' { npm run package }

    $version = (Get-Content -Raw -LiteralPath (Join-Path $root 'package.json') | ConvertFrom-Json).version
    $installer = Join-Path $dist "TheWriter-Setup-$version.exe"
    foreach ($file in @($installer, (Join-Path $dist 'win-unpacked/TheWriter.exe'), (Join-Path $dist 'latest.yml'))) {
        if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "The package is missing $file." }
    }
    $personal = @(Get-ChildItem -LiteralPath (Join-Path $dist 'win-unpacked') -Recurse -File -Include '*.db', '*.db-wal', '*.db-shm', '.env')
    if ($personal.Count -gt 0) { throw 'The package contains database or environment files.' }

    New-Item -ItemType Directory -Force -Path $artifacts | Out-Null
    [ordered]@{
        commit = (git rev-parse HEAD)
        uncommittedChanges = [bool](git status --porcelain)
        version = $version
        installer = "dist/TheWriter-Setup-$version.exe"
        installerSha256 = (Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash
        installerRun = $false
        uiValidatedByPerson = $false
    } | ConvertTo-Json | Set-Content -LiteralPath $evidence
    Write-Host 'Verification passed.'
}
finally {
    Pop-Location
}
