---
name: brotato-wiki
description: Move Brotato Wiki text through a small MediaWiki API client with a PowerShell CLI for configuration, access checks, reads, history, templates, drafts, diffs, previews, and revision-safe saves. Use when a Brotato Wiki task needs terminal transport, authentication, or publication.
---

# Brotato Wiki

This plugin is the transport half of Brotato Wiki work and attaches to the
Writing plugin. Writing owns the editorial contract: page families, shared
data, templates, translation, sourcing, and version/DLC/mod scope. This plugin
owns moving text in and out of `https://brotato.wiki.spellsandguns.com/`
through a minimal MediaWiki API client written for this one site with the
Python standard library (`scripts/wiki.py`), so there is no framework to
install, configure, or cache.

The plugin is installable on its own, but when Writing is available, load its
Brotato Wiki branch contract for editorial decisions first.

## Read before acting

1. [CLI workflow](../../references/cli-workflow.md) for commands, configuration,
   authentication, and the draft-to-publish loop.
2. [Sources and verification](../../references/sources.md) when a fact needs
   evidence.
3. [Editing map](../../references/editing.md) when the target's template or
   shared-data owner is unclear.

## Requirements

- PowerShell 7 for the wrapper.
- Python 3.10 or newer, preferably through `uv` (`uv run --no-project python`).
  The client uses only the standard library (`urllib`, `http.cookiejar`,
  `json`); no packages are installed or required.
- Run `pwsh ./scripts/wiki.ps1 login` once to create an encrypted persistent
  session in the browser, `pwsh ./scripts/wiki.ps1 check` to inspect it, and
  `pwsh ./scripts/wiki.ps1 logout` to remove it. Existing BotPassword
  environment variables remain supported as a fallback.
- The bundled MCP app exposes the same page as the `wiki_login` tool; both
  routes open a loopback login page and save the same encrypted session.

## Posture

Reading and drafting are free. The `check` command authenticates and inspects
rights without changing a page. Publishing requires an explicit user request,
an approved diff, and a configured bot password. Report success only after
the CLI returns the new revision ID and the re-read matches.
