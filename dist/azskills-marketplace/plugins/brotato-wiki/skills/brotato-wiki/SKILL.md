---
name: brotato-wiki
description: Move Brotato Wiki text through a small MediaWiki API client with a PowerShell CLI for configuration, access checks, reads, history, templates, drafts, diffs, previews, per-entry data-template edits, section edits, index-row inserts, page creation, revision-safe saves, read-only file info, and manual-upload checklists. Use when a Brotato Wiki task needs terminal transport, authentication, or text publication.
---

# Brotato Wiki

This plugin is the transport half of Brotato Wiki work and attaches to the
Writing plugin. Writing owns the editorial contract: page families, shared
data, templates, translation, sourcing, and version/DLC/mod scope. This plugin
owns moving text in and out of `https://brotato.wiki.spellsandguns.com/`
through a minimal MediaWiki API client written for this one site with the
Python standard library (`scripts/wiki.py` over `scripts/wiki_lib/`), so there
is no framework to install, configure, or cache.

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

- In Codex, open the plugin details page and its settings to adjust the default
  search limit, request timeout, read attempts, and login-page lifetime. Local
  Desktop settings also offer login/configuration, connection check, and logout
  actions. This uses the `openai/settings` MCP extension; clients without that
  surface can invoke `wiki_login` to use the same preferences in the browser.
  Preferences persist outside the plugin cache and apply on the next operation.
- PowerShell 7 for the wrapper.
- Python 3.10 or newer, preferably through `uv` (`scripts/run-python.ps1`
  resolves it with `uv python find --no-project`).
  The client uses only the standard library (`urllib`, `http.cookiejar`,
  `json`); no packages are installed or required.
- Run `pwsh ./scripts/wiki.ps1 login` once to create an encrypted persistent
  session in the browser, `pwsh ./scripts/wiki.ps1 check` to inspect it, and
  `pwsh ./scripts/wiki.ps1 logout` to remove it. The login page shows the
  current session state and can sign out. Existing BotPassword environment
  variables remain supported as a fallback, and the legacy `config` command is
  deprecated in favor of `login`.
- The bundled MCP app exposes the same page as the `wiki_login` tool plus the
  read-only `wiki_check`, `wiki_get`, `wiki_search`, `wiki_get_entry`, and
  `wiki_preview_entry` tools, `wiki_edit_entry` for one entry at a time,
  `wiki_add_data_entry`, `wiki_edit_section`, `wiki_insert_index_row`,
  `wiki_create_page`, the read-only `wiki_plan_new_entry`, `wiki_logout`, and
  `wiki_settings_read`/`wiki_settings_update`. File tools are the read-only
  `wiki_file_info`, and `wiki_plan_upload`. Whole-page publication stays in the CLI.
  Both login routes open a loopback page and save the same encrypted session.
  Image uploads are not done through the API: `wiki_plan_upload` writes a
  checklist under `docs/` and the human uploads the files in the wiki browser.

## Posture

Reading and drafting are free. The `check` command authenticates and inspects
rights without changing a page. Publishing requires an explicit user request,
an approved diff, and a configured bot password. Report success only after
the CLI returns the new revision ID and the re-read matches.

File uploads are blocked at the transport layer. When a task needs images,
write a checklist with `plan-upload` and ask the human to upload them by hand;
afterwards `file-info` confirms the saved name, sha1, and size.

For `Template:Character Data`, `Template:Item Data`, `Template:Weapon Data`,
`Template:Enemy Data`, `Template:Boss Data`, and `Template:Elite Data`, update
one entry at a time with `get-entry` → `preview-entry` → `edit-entry` →
re-read, or `preview-add-entry` → `add-entry` → re-read for a new key. Never
build a table and write every entry in one save. Article pages change one
`== section ==` at a time (`preview-section` → `edit-section`), index pages
gain one row at a time (`preview-row` → `add-row`), and new pages use
`create` (createonly). `plan-entry` lists the ordered steps for a new item,
weapon, or character.
