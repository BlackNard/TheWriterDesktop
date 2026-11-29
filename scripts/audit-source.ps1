#requires -Version 7
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

$forbidden = '(^|/)(node_modules|dist|out|outputs|artifacts)/|\.(db|db-wal|db-shm|sqlite|exe|msi|pfx|p12|pem|key)$|(^|/)\.env(\.|$)'
$secrets = 'gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----'

$paths = @(git -C $root -c core.quotepath=off log HEAD --name-only --pretty=format: | Where-Object { $_ } | Sort-Object -Unique)
if ($LASTEXITCODE -ne 0) { throw 'git log failed; is the history fetched (fetch-depth: 0)?' }
$problems = New-Object System.Collections.Generic.List[string]
foreach ($path in $paths) {
    if ($path -match $forbidden) { $problems.Add("forbidden file in history: $path") }
}

$revisions = @(git -C $root rev-list HEAD)
if ($LASTEXITCODE -ne 0) { throw 'git rev-list failed.' }
foreach ($revision in $revisions) {
    $hits = @(git -C $root grep -I -l -E -e $secrets $revision -- . ':(exclude)scripts/audit-source.ps1')
    if ($LASTEXITCODE -gt 1) { throw 'git grep failed.' }
    foreach ($hit in $hits) { $problems.Add("possible secret: $hit") }
}

if ($problems.Count -gt 0) {
    Write-Host "Source audit FAILED ($($problems.Count) problem(s)):"
    $problems | ForEach-Object { Write-Host "  $_" }
    exit 1
}
Write-Host "Source audit passed ($($revisions.Count) commit(s), $($paths.Count) path(s))."
exit 0
