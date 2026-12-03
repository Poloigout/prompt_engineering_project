# Construit <GroupName>.zip (rapport + code.zip) a partir du dernier commit.
# Usage : powershell -File scripts/package.ps1 -GroupName Groupe1 -Report C:\chemin\rapport.pdf
# git archive ne prend que les fichiers suivis : ni node_modules, ni .env.
# Le sous-module lib/forge-std n'est pas inclus.
param(
    [Parameter(Mandatory = $true)][string]$GroupName,
    [Parameter(Mandatory = $true)][string]$Report
)
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$reportPath = (Resolve-Path -LiteralPath $Report).Path

if (git -C $root status --porcelain) {
    throw 'Des changements ne sont pas commites : ils seraient absents de code.zip.'
}

$staging = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $staging | Out-Null
try {
    $code = Join-Path $staging 'code.zip'
    git -C $root archive --format=zip --output=$code HEAD
    if ($LASTEXITCODE -ne 0) { throw 'git archive a echoue.' }
    Copy-Item -LiteralPath $reportPath -Destination $staging

    $target = Join-Path (Split-Path -Parent $root) "$GroupName.zip"
    Compress-Archive -Path (Join-Path $staging '*') -DestinationPath $target -Force
    Write-Host "Archive creee : $target"
}
finally {
    Remove-Item -LiteralPath $staging -Recurse -Force
}
