#!/usr/bin/env pwsh
<#+
.SYNOPSIS
    Site-specific MediaWiki API CLI with browser login and revision-safe publication.
.EXAMPLE
    pwsh ./scripts/wiki.ps1 login
.EXAMPLE
    pwsh ./scripts/wiki.ps1 get Weapons
.EXAMPLE
    pwsh ./scripts/wiki.ps1 publish Weapons ./draft.wikitext -Base 12345 -Summary 'Fix damage value'
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory, Position = 0)]
    [ValidateSet('config', 'login', 'logout', 'check', 'info', 'search', 'get', 'history', 'templates', 'download', 'diff', 'preview', 'publish')]
    [string]$Command,
    [Parameter(Position = 1)]
    [string]$Title,
    [Parameter(Position = 2)]
    [string]$Path,
    [int]$Limit = 10,
    [string]$Summary,
    [string]$Base,
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$forward = @('--command', $Command)
if ($PSBoundParameters.ContainsKey('Limit')) { $forward += @('--limit', $Limit) }
if ($Title) { $forward += @('--title', $Title) }
if ($Path) { $forward += @('--path', $Path) }
if ($Summary) { $forward += @('--summary', $Summary) }
if ($Base) { $forward += @('--base', $Base) }
if ($Force) { $forward += '--force' }

& (Join-Path $PSScriptRoot 'run-python.ps1') wiki.py @forward
exit $LASTEXITCODE
