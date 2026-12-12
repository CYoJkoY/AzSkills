#!/usr/bin/env pwsh
<#
.SYNOPSIS
    Brotato Wiki transport CLI backed by a small MediaWiki API client.

.DESCRIPTION
    Drives https://brotato.wiki.spellsandguns.com/ through the standard-library
    MediaWiki API client in wiki.py; no third-party packages are needed. Reads
    and previews are read-only. `publish` saves only with an explicit summary
    and aborts when the live revision moved since the draft was based on it.
    Python runs through `uv run --no-project python` when uv is available.

.EXAMPLE
    pwsh ./scripts/wiki.ps1 get Weapons
.EXAMPLE
    pwsh ./scripts/wiki.ps1 config
.EXAMPLE
    pwsh ./scripts/wiki.ps1 login
.EXAMPLE
    pwsh ./scripts/wiki.ps1 check
.EXAMPLE
    pwsh ./scripts/wiki.ps1 publish Weapons .\drafts\Weapons.wikitext -Base 12345 -Summary "Fix damage value"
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
$env:PYTHONIOENCODING = 'utf-8'
$scriptPath = Join-Path $PSScriptRoot 'wiki.py'

if ($Command -eq 'config') {
    $wikiUser = Read-Host 'BotPasswords login name (User@Label)'
    if ([string]::IsNullOrWhiteSpace($wikiUser)) {
        throw 'The BotPasswords login name cannot be empty.'
    }

    $securePassword = Read-Host 'Bot password' -AsSecureString
    if ($securePassword.Length -eq 0) {
        throw 'The bot password cannot be empty.'
    }

    $passwordPointer = [IntPtr]::Zero
    try {
        $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
        $wikiPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
        [Environment]::SetEnvironmentVariable('BROTATO_WIKI_USER', $wikiUser, 'User')
        [Environment]::SetEnvironmentVariable('BROTATO_WIKI_PASSWORD', $wikiPassword, 'User')
        $env:BROTATO_WIKI_USER = $wikiUser
        $env:BROTATO_WIKI_PASSWORD = $wikiPassword
    }
    finally {
        if ($passwordPointer -ne [IntPtr]::Zero) {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
        }
        $securePassword.Dispose()
    }

    Write-Host 'Credentials saved for your Windows user. Checking the login and wiki rights now...'
    $Command = 'check'
}

$uv = Get-Command uv -ErrorAction SilentlyContinue
if ($uv) {
    $runner = $uv.Source
    $runnerArguments = @('run', '--no-project', 'python')
}
else {
    $python = Get-Command python -ErrorAction Stop
    $runner = $python.Source
    $runnerArguments = @()
}

$forward = @('--command', $Command, '--limit', $Limit)
if ($Title) { $forward += @('--title', $Title) }
if ($Path) { $forward += @('--path', $Path) }
if ($Summary) { $forward += @('--summary', $Summary) }
if ($Base) { $forward += @('--base', $Base) }
if ($Force) { $forward += '--force' }

& $runner @runnerArguments $scriptPath @forward
exit $LASTEXITCODE
