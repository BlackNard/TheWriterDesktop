#requires -Version 7
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Notes,
    [switch]$Publish
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path -Parent $PSScriptRoot

$evidencePath = Join-Path $root 'artifacts/verification.json'
if (-not (Test-Path -LiteralPath $evidencePath -PathType Leaf)) { throw 'Run scripts/verify.ps1 first.' }
$evidence = Get-Content -Raw -LiteralPath $evidencePath | ConvertFrom-Json
if ($evidence.uncommittedChanges) { throw 'The verified build included uncommitted changes. Commit and verify again.' }
$notesPath = (Resolve-Path -LiteralPath $Notes).Path

Push-Location $root
try {
    git fetch -q origin main
    if ($LASTEXITCODE -ne 0) { throw 'origin/main could not be read.' }
    git merge-base --is-ancestor $evidence.commit origin/main
    if ($LASTEXITCODE -ne 0) { throw 'The verified commit is not on main.' }
    git diff --quiet $evidence.commit origin/main
    if ($LASTEXITCODE -ne 0) { throw 'main has changed since the verified commit. Verify main again.' }

    $installer = Join-Path $root $evidence.installer
    if ((Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash -ne $evidence.installerSha256) { throw 'The installer is not the verified one.' }
    $latest = Join-Path $root 'dist/latest.yml'
    $description = Get-Content -Raw -LiteralPath $latest
    $name = Split-Path -Leaf $installer
    $stream = [IO.File]::OpenRead($installer)
    try { $digest = [Convert]::ToBase64String([Security.Cryptography.SHA512]::HashData($stream)) }
    finally { $stream.Dispose() }
    foreach ($expected in @("version: $($evidence.version)", $name, $digest)) {
        if (-not $description.Contains($expected)) { throw "latest.yml does not describe the verified installer: $expected" }
    }

    $tag = "v$($evidence.version)"
    if (git ls-remote --tags origin "refs/tags/$tag") { throw "$tag is already released. Raise the version in package.json." }
    if (-not $Publish) {
        Write-Host "Ready to release $tag from $($evidence.commit): $name and latest.yml. Run again with -Publish."
        return
    }
    gh release create $tag $installer $latest --target $evidence.commit --title "TheWriter $($evidence.version)" --notes-file $notesPath
    if ($LASTEXITCODE -ne 0) { throw 'The release could not be created.' }
}
finally {
    Pop-Location
}
