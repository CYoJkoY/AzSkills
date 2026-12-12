#!/usr/bin/env pwsh
<#
.SYNOPSIS
    Brotato Wiki transport CLI backed by the locally installed Pywikibot.

.DESCRIPTION
    Wraps Pywikibot for https://brotato.wiki.spellsandguns.com/. Reads and
    previews are read-only. `publish` saves only with an explicit summary and
    aborts when the live revision moved since the draft was based on it.

.EXAMPLE
    pwsh ./scripts/wiki.ps1 get Weapons
.EXAMPLE
    pwsh ./scripts/wiki.ps1 publish Weapons .\drafts\Weapons.wikitext --summary "Fix damage value"
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory, Position = 0)]
    [ValidateSet('info', 'search', 'get', 'history', 'templates', 'download', 'diff', 'preview', 'publish')]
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
$env:PYTHONIOENCODING = 'utf-8'
$scriptPath = Join-Path $PSScriptRoot 'wiki.py'

$forward = @('--command', $Command, '--limit', $Limit)
if ($Title) { $forward += @('--title', $Title) }
if ($Path) { $forward += @('--path', $Path) }
if ($Summary) { $forward += @('--summary', $Summary) }
if ($Base) { $forward += @('--base', $Base) }
if ($Force) { $forward += '--force' }

& python $scriptPath @forward
exit $LASTEXITCODE
