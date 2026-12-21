# Brotato Wiki read-only workflow

The plugin reads `https://brotato.wiki.spellsandguns.com/` through a small
MediaWiki client and PowerShell CLI. It can inspect pages, history, templates,
file metadata, compare drafts, and render previews. It cannot edit or create a
wiki page, change a file page, or upload a file. The transport only permits
MediaWiki `query`, `parse`, and `login` actions. No MCP server is included.

The assistant must not bypass this boundary with browser automation, another
API client, or another tool, even when asked directly. It should prepare exact
wikitext and clear browser instructions; the user makes and saves changes
themselves.

## Setup and read access

PowerShell 7 and Python 3.10+ are required. The wrapper uses `uv` when
available, then a usable Python interpreter. It installs no packages.

Run from the plugin root to sign in, inspect connectivity, or sign out:

```powershell
pwsh ./scripts/wiki.ps1 login
pwsh ./scripts/wiki.ps1 check
pwsh ./scripts/wiki.ps1 logout
```

The local login page stores an encrypted session using Windows DPAPI. Read
access does not require an account with wiki edit rights. `check` reports API
reachability, authenticated identity, and the account's edit right as
information only; it does not change a page.

## Read and prepare a proposal

```powershell
pwsh ./scripts/wiki.ps1 info
pwsh ./scripts/wiki.ps1 search "Search text"
pwsh ./scripts/wiki.ps1 get Weapons
pwsh ./scripts/wiki.ps1 history Weapons --limit 10
pwsh ./scripts/wiki.ps1 templates Weapons
pwsh ./scripts/wiki.ps1 download Weapons .\drafts\Weapons.wikitext
pwsh ./scripts/wiki.ps1 diff Weapons .\drafts\Weapons.wikitext
pwsh ./scripts/wiki.ps1 preview Weapons .\drafts\Weapons.wikitext
pwsh ./scripts/wiki.ps1 get-entry 'Template:Weapon Data' flaming_bat
pwsh ./scripts/wiki.ps1 preview-entry 'Template:Weapon Data' flaming_bat -Base 8918 -Path .\flaming_bat.wikitext
pwsh ./scripts/wiki.ps1 preview-add-entry 'Template:Item Data' -Key 'Rusty Antenna' -Base 8907 -Path .\rusty_antenna.wikitext
pwsh ./scripts/wiki.ps1 preview-section 'Rusty Antenna' -Section 'Update History' -Base 8901 -Path .\history.wikitext
pwsh ./scripts/wiki.ps1 preview-row 'Items' -Kind item -Key 'Rusty Antenna' -Anchor 'Rotten Tomato' -Base 8908
pwsh ./scripts/wiki.ps1 plan-entry 'Rusty Antenna' -Kind item -Anchor 'Rotten Tomato'
pwsh ./scripts/wiki.ps1 file-info Rusty_Antenna.png
pwsh ./scripts/wiki.ps1 plan-upload -Files .\a.png, .\b.png -Output ..\docs\manual-upload-items.md -Purpose "Item icons" -Source "Game files, CC BY-SA 4.0"
```

`get` and `download` include the live revision ID. `diff` compares a local
draft with the current page. `preview` and the focused preview commands use
MediaWiki parse and do not save. `plan-entry` lists the pages a new item,
weapon, or character normally affects. `plan-upload` writes a local Markdown
checklist inside `docs/`; this creates no wiki content.

`get-entry`, `preview-entry`, and `preview-add-entry` support the
`Character Data`, `Item Data`, `Weapon Data`, `Enemy Data`, `Boss Data`, and
`Elite Data` templates. For an existing key, `preview-entry` changes one entry
in memory. `preview-add-entry` shows a proposed insertion before `#default`.
`preview-section` replaces one named section in memory. `preview-row` shows a
proposed index row. These commands return material for the assistant to explain
and the user to apply manually.

## Apply changes in the browser

The site is at `https://brotato.wiki.spellsandguns.com/`. For each proposed
change, the assistant should identify the exact page and provide the relevant
source patch. The user can then:

1. Open the page and select **Edit source** (or the page's section edit link).
2. Confirm the page title and current source still match the revision used for
   the proposal.
3. Replace only the named section or data entry, or insert the new row at the
   stated anchor. For a new article, create the page in the wiki browser and
   paste the provided starter text.
4. Review the wiki's rendered preview for broken templates, images, tables, and
   links; compare the change with the old source.
5. Enter a concise edit summary, then save manually if the result is correct.
6. Reopen the page and confirm the saved content. If the revision changed or
   the wiki reports an error, stop and share the new revision or error for
   updated guidance.

For a new item, weapon, or character, work through the article page, its shared
data template entry, and the matching index row separately. Do not combine
multiple data entries into a whole-template replacement. For images, the user
uploads through
[`Special:Upload`](https://brotato.wiki.spellsandguns.com/Special:Upload); the
plugin can only prepare the checklist and inspect a `File:` page afterward.

Never claim a wiki change was saved by this plugin. A CLI preview, draft, diff,
or checklist is not a published edit.
