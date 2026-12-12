#requires -Version 7
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9._-]+$')][string]$Name,
    [Parameter(Mandatory)][string]$TestGuide
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path -Parent $PSScriptRoot

$evidencePath = Join-Path $root 'artifacts/verification.json'
if (-not (Test-Path -LiteralPath $evidencePath -PathType Leaf)) { throw 'Run scripts/verify.ps1 first.' }
$evidence = Get-Content -Raw -LiteralPath $evidencePath | ConvertFrom-Json
if ($evidence.uncommittedChanges) { throw 'The verified build included uncommitted changes. Commit and verify again.' }
$guide = (Resolve-Path -LiteralPath $TestGuide).Path

$source = Join-Path $root 'dist/win-unpacked'
$installer = Join-Path $root $evidence.installer
if (-not (Test-Path -LiteralPath (Join-Path $source 'TheWriter.exe') -PathType Leaf)) { throw 'The packaged app is missing.' }
if ((Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash -ne $evidence.installerSha256) { throw 'The installer is not the verified one.' }

$outputs = Join-Path $root 'outputs'
$build = Join-Path $outputs "Builds/TheWriter-$Name"
$archive = Join-Path $outputs "Archives/TheWriter-$Name-win-x64.zip"
$setup = Join-Path $outputs "Installers/TheWriter-Setup-$($evidence.version)-$Name.exe"
foreach ($path in @($build, $archive, $setup)) {
    if (Test-Path -LiteralPath $path) { throw "Delivery destination already exists: $path" }
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $path) | Out-Null
}

$sample = Join-Path $root 'artifacts/sample-data'
if (Test-Path -LiteralPath $sample) { Remove-Item -LiteralPath $sample -Recurse -Force }
& node (Join-Path $PSScriptRoot 'seed-sample.mjs') $sample
if ($LASTEXITCODE -ne 0) { throw 'The sample data could not be written.' }

Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($source, $archive, [IO.Compression.CompressionLevel]::Optimal, $false)
[IO.Compression.ZipFile]::ExtractToDirectory($archive, $build)
Copy-Item -LiteralPath $installer -Destination $setup
foreach ($file in @($archive, $setup)) {
    $hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
    Set-Content -LiteralPath "$file.sha256" -Value "$hash  $(Split-Path -Leaf $file)"
}

Copy-Item -LiteralPath $guide -Destination (Join-Path $build 'HOW-TO-TEST.md')

Move-Item -LiteralPath $sample -Destination (Join-Path $build 'sample-data')
Set-Content -LiteralPath (Join-Path $build 'TheWriter with sample data.cmd') -Encoding ascii -Value @(
    '@echo off'
    'set "THEWRITER_USER_DATA=%~dp0sample-data"'
    'start "" "%~dp0TheWriter.exe"'
)

Set-Content -LiteralPath (Join-Path $build 'BUILD-INFO.txt') -Value @(
    "Build: $Name"
    "Version: $($evidence.version)"
    "Commit: $($evidence.commit)"
)
Set-Content -LiteralPath (Join-Path $outputs 'README.md') -Value @(
    '# TheWriter outputs'
    ''
    '- Builds/: runnable builds to test, one folder per issue. Each has HOW-TO-TEST.md.'
    '- Archives/: portable ZIP copies and checksums.'
    '- Installers/: setup files and checksums.'
    ''
    "Current build: Builds/TheWriter-$Name/TheWriter.exe"
    ''
    'Earlier builds are kept.'
)
Write-Host "Delivered: $(Join-Path $build 'TheWriter.exe')"
