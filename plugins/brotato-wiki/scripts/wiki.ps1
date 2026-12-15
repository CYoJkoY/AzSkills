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
.EXAMPLE
    pwsh ./scripts/wiki.ps1 get-entry 'Template:Weapon Data' flaming_bat
.EXAMPLE
    pwsh ./scripts/wiki.ps1 edit-entry 'Template:Weapon Data' flaming_bat -Base 8918 -Path ./entry.wikitext -Summary 'Fix damage for Flaming Bat'
.EXAMPLE
    pwsh ./scripts/wiki.ps1 file-info Rusty_Antenna.png
.EXAMPLE
    pwsh ./scripts/wiki.ps1 plan-upload -Files ./a.png,./b.png -Output ../docs/manual-upload-a-b.md -Purpose '物品图标' -Source '游戏文件，CC BY-SA 4.0' -Note '先用 file-info 确认无同名文件'
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory, Position = 0)]
    [ValidateSet('config', 'login', 'logout', 'check', 'info', 'search', 'get', 'history', 'templates', 'download', 'diff', 'preview', 'publish', 'get-entry', 'preview-entry', 'edit-entry', 'preview-add-entry', 'add-entry', 'preview-section', 'edit-section', 'create', 'plan-entry', 'preview-row', 'add-row', 'file-info', 'plan-upload')]
    [string]$Command,
    [Parameter(Position = 1)]
    [string]$Title,
    [Parameter(Position = 2)]
    [string]$Path,
    [int]$Limit = 10,
    [string]$Summary,
    [string]$Base,
    [string]$Key,
    [string]$Section,
    [string]$Anchor,
    [ValidateSet('item', 'weapon', 'character', 'enemy', 'elite', 'boss')]
    [string]$Kind = 'item',
    [string]$Text,
    [string[]]$Files,
    [string[]]$Name,
    [string]$DescriptionPath,
    [string]$Purpose,
    [string]$Source,
    [string]$Note,
    [string]$Output,
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$forward = @('--command', $Command)
if ($PSBoundParameters.ContainsKey('Limit')) { $forward += @('--limit', $Limit) }
if ($Title) { $forward += @('--title', $Title) }
if ($Path) { $forward += @('--path', $Path) }
if ($Key) { $forward += @('--key', $Key) }
if ($Section) { $forward += @('--section', $Section) }
if ($Anchor) { $forward += @('--anchor', $Anchor) }
if ($PSBoundParameters.ContainsKey('Kind')) { $forward += @('--kind', $Kind) }
if ($Text) { $forward += @('--text', $Text) }
if ($Summary) { $forward += @('--summary', $Summary) }
if ($Base) { $forward += @('--base', $Base) }
if ($Files) { $forward += @('--files'); $forward += $Files }
if ($Name) { $forward += @('--name'); $forward += $Name }
if ($DescriptionPath) { $forward += @('--description-path', $DescriptionPath) }
if ($Purpose) { $forward += @('--purpose', $Purpose) }
if ($Source) { $forward += @('--source', $Source) }
if ($Note) { $forward += @('--note', $Note) }
if ($Output) { $forward += @('--output', $Output) }
if ($Force) { $forward += '--force' }

& (Join-Path $PSScriptRoot 'run-python.ps1') wiki.py @forward
exit $LASTEXITCODE
