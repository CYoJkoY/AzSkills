---
name: brotato-wiki
description: Move Brotato Wiki text through the local Pywikibot package with a PowerShell CLI for reads, history, templates, drafts, diffs, previews, and revision-safe saves. Use when a Brotato Wiki task needs terminal transport, authentication, or publication.
---

# Brotato Wiki

This plugin is the transport half of Brotato Wiki work and attaches to the
Writing plugin. Writing owns the editorial contract: page families, shared
data, templates, translation, sourcing, and version/DLC/mod scope. This plugin
owns moving text in and out of `https://brotato.wiki.spellsandguns.com/`
through the locally installed [Pywikibot](https://github.com/wikimedia/pywikibot)
package.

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
- Python with the Pywikibot package already installed (`python -m pip show
  pywikibot`). The wrapper never installs packages.
- Run `pwsh ./scripts/wiki.ps1 config` to save and validate a user-owned
  BotPassword, or `pwsh ./scripts/wiki.ps1 check` to inspect an existing setup.

## Posture

Reading and drafting are free. The `check` command authenticates and inspects
rights without changing a page. Publishing requires an explicit user request,
an approved diff, and a configured bot password. Report success only after
the CLI returns the new revision ID and the re-read matches.
