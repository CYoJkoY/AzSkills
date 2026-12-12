#!/usr/bin/env pwsh
param(
    [Parameter(Mandatory, Position = 0)]
    [string]$Script,
    [Parameter(Position = 1, ValueFromRemainingArguments)]
    [string[]]$ScriptArguments
)

$ErrorActionPreference = 'Stop'
$env:PYTHONIOENCODING = 'utf-8'
$env:PYTHONDONTWRITEBYTECODE = '1'
$uv = Get-Command uv -CommandType Application -ErrorAction SilentlyContinue
if ($uv) {
    $pythonPath = & $uv.Source python find --no-project '>=3.10' --no-config
    if ($LASTEXITCODE -ne 0) {
        throw 'uv could not find Python 3.10+. Run: uv python install 3.12'
    }
    $pythonPath = "$pythonPath".Trim()
}
else {
    $python = Get-Command python -CommandType Application -ErrorAction SilentlyContinue
    if (-not $python -or $python.Source -like '*\Microsoft\WindowsApps\*') {
        throw 'Install uv and run: uv python install 3.12. No usable Python interpreter was found.'
    }
    $pythonPath = $python.Source
}

$scriptPath = if ([System.IO.Path]::IsPathRooted($Script)) { $Script } else { Join-Path $PSScriptRoot $Script }
& $pythonPath -B $scriptPath @ScriptArguments
exit $LASTEXITCODE
