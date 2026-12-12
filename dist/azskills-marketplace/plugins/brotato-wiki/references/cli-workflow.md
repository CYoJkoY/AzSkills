# Brotato Wiki CLI workflow

The Brotato Wiki at `https://brotato.wiki.spellsandguns.com/` is MediaWiki
1.43. The transport is a small MediaWiki API client written for this one site
in `scripts/wiki.py` and `scripts/wiki_lib/` (Python standard library only) and
driven by `scripts/wiki.ps1`; Codex keeps the editorial decisions. `login` stores an
encrypted persistent session, `check` authenticates without changing pages,
and `edit-entry` (or a whole-page `publish`) is the only command that saves
Wiki pages. Both require an edit summary.

## Responsibility split

| Stage | Owner | Output |
| :--- | :--- | :--- |
| Research and source reconciliation | Codex (Writing contract) | Facts with page/revision or patch evidence |
| Editorial decisions and wording | Codex (Writing contract) | Draft wikitext, edit summary, diff review |
| Page and revision reads | API client (`action=query`) | Raw wikitext, revision ID, timestamp |
| Structural edit | `edit-entry` (one entry) or a reviewed whole-page draft | Minimal patch that preserves unrelated entries |
| Preview | API client (`action=parse`) | Rendered HTML for inspection, no save |
| Save | API client (`action=edit`) with `baserevid` and `basetimestamp`, then a fresh read | Verified revision ID or conflict error |
| Credentials | User-owned bot password | Stored outside the repository |

## Setup and credential check

### Configure in Codex

Open **Plugins → Brotato Wiki → Settings** in a Codex client supporting
the OpenAI Structured Settings extension (`openai/settings`). The plugin
details page renders native controls for these shared preferences:

| Preference | Default | Range |
| :--- | :--- | :--- |
| Default search/history limit | 10 | 1–50 |
| API request timeout, seconds | 60 | 5–120 |
| Read attempts, including the first | 3 | 1–5 |
| Local login-page lifetime, seconds | 300 | 60–1800 |

On local Desktop, the account group also offers **登录与配置（打开本地页面）**,
**检查连接与编辑权限**, and **退出并移除本地会话**. The first opens the browser
page for signing in or changing the same preferences. Hosts that do not expose
Structured Settings can still invoke `wiki_login` to open this page. Saving
preferences finishes that invocation; reopen it to sign in afterward.

`wiki_settings_read` returns the schema, values, and action layout without
network access. `wiki_settings_update` accepts only changed fields in `set`,
validates the whole update, and writes atomically to
`%APPDATA%\AzSkills\BrotatoWiki\settings.json`. It stores no credentials.
The CLI and MCP load this file on each operation, so no restart is needed;
login-page lifetime applies to the next page opened. An explicit CLI `-Limit`
or MCP search `limit` overrides the saved default. The API endpoint remains
fixed to this wiki. Login and edit submissions always have one attempt.

### Sign in and verify

The client talks to `https://brotato.wiki.spellsandguns.com/api.php` directly,
so there is no family file, `user-config.py`, or package to install.

For writes, create a BotPassword in the wiki account settings with only the
rights you need. Then sign in once from the plugin root; this opens a login
page in your browser:

```powershell
pwsh ./scripts/wiki.ps1 login
```

Enter the BotPasswords login name (`User@Label`) and bot password in the page.
After the page confirms the account has the `edit` right, it saves the wiki
session encrypted with Windows DPAPI under
`%APPDATA%\AzSkills\BrotatoWiki\session.bin`. Only the same Windows user on
the same computer can decrypt it. The BotPassword itself is not saved.

The bundled MCP app exposes the same page as the `wiki_login` tool, so either
route works. It also exposes the read-only `wiki_check`, `wiki_get`,
`wiki_search`, `wiki_get_entry`, and `wiki_preview_entry` tools plus
`wiki_edit_entry`, which changes exactly one entry. The write tools
`wiki_add_data_entry`, `wiki_edit_section`, `wiki_insert_index_row`, and
`wiki_create_page` follow the same one-edit-at-a-time rules, and the read-only
`wiki_plan_new_entry` returns the staged plan. Whole-page publication stays in
the CLI. The page runs on the loopback
interface, is reachable only from this computer, uses a fresh URL for each
run, shows the current session state with a sign-out button, and never echoes
the password. Close it after it reports the saved session.

`scripts/run-python.ps1` runs Python through `uv python find --no-project`
when `uv` is on PATH, which avoids a broken `python` shim; it falls back to
`python` otherwise. The wrapper and the MCP server both use it.

The session is reused by `check` and `publish`; public read commands also send
it when available. Log out to remove the local session file:

```powershell
pwsh ./scripts/wiki.ps1 logout
```

Existing `BROTATO_WIKI_USER` and `BROTATO_WIKI_PASSWORD` variables remain a
fallback for `check` and `publish`. The legacy `config` command is deprecated:
it no longer writes environment variables and instead opens the same browser
login page as `login`.

Run the check again at any time:

```powershell
pwsh ./scripts/wiki.ps1 check
```

It reports the Python version, the transport, wiki API connectivity, login
identity, `edit` right, `createpage` right, and whether the account is blocked.
It reuses the saved session when available and never changes a page. Exit codes: `0` means
the account has the general edit right, `2` means credentials are incomplete,
and `1` means the API, login, or permissions check failed. Protected pages and
site filters can still reject an edit; the API reports that failure when saving.

Never place credentials in a page, draft, diff, log, commit, or chat
transcript. Grant only read, edit existing pages, and create pages when
required. Windows user environment variables are available to processes
running as your account, so use a dedicated BotPassword rather than your
account password.

The encrypted session file contains the authenticated wiki cookies. Cookies
are decrypted into memory for each CLI process. `download` writes the requested
draft file; the client creates no framework configuration files.

## Commands

Run from the plugin root:

```powershell
pwsh ./scripts/wiki.ps1 info
pwsh ./scripts/wiki.ps1 login
pwsh ./scripts/wiki.ps1 logout
pwsh ./scripts/wiki.ps1 check
pwsh ./scripts/wiki.ps1 search "Search text"
pwsh ./scripts/wiki.ps1 get Weapons
pwsh ./scripts/wiki.ps1 history Weapons --limit 10
pwsh ./scripts/wiki.ps1 templates Weapons
pwsh ./scripts/wiki.ps1 download Weapons .\drafts\Weapons.wikitext
pwsh ./scripts/wiki.ps1 diff Weapons .\drafts\Weapons.wikitext
pwsh ./scripts/wiki.ps1 preview Weapons .\drafts\Weapons.wikitext
pwsh ./scripts/wiki.ps1 publish Weapons .\drafts\Weapons.wikitext -Base 12345 -Summary "Fix damage value; source: patch 1.3.0"
pwsh ./scripts/wiki.ps1 get-entry 'Template:Weapon Data' flaming_bat
pwsh ./scripts/wiki.ps1 preview-entry 'Template:Weapon Data' flaming_bat -Base 8918 -Path .\flaming_bat.wikitext
pwsh ./scripts/wiki.ps1 edit-entry 'Template:Weapon Data' flaming_bat -Base 8918 -Path .\flaming_bat.wikitext -Summary "Fix Flaming Bat damage; source: patch 1.3.0"
pwsh ./scripts/wiki.ps1 preview-add-entry 'Template:Item Data' -Key 'Rusty Antenna' -Base 8907 -Path .\rusty_antenna.wikitext
pwsh ./scripts/wiki.ps1 add-entry 'Template:Item Data' -Key 'Rusty Antenna' -Base 8907 -Path .\rusty_antenna.wikitext -Summary "Add Rusty Antenna data; source: patch 1.2.0.0"
pwsh ./scripts/wiki.ps1 preview-section 'Rusty Antenna' -Section 'Update History' -Base 8901 -Path .\history.wikitext
pwsh ./scripts/wiki.ps1 edit-section 'Rusty Antenna' -Section 'Update History' -Base 8901 -Path .\history.wikitext -Summary "Record 1.2.0.0 addition"
pwsh ./scripts/wiki.ps1 preview-row 'Items' -Kind item -Key 'Rusty Antenna' -Anchor 'Rotten Tomato' -Base 8908
pwsh ./scripts/wiki.ps1 add-row 'Items' -Kind item -Key 'Rusty Antenna' -Anchor 'Rotten Tomato' -Base 8908 -Summary "Add Rusty Antenna to the item list"
pwsh ./scripts/wiki.ps1 plan-entry 'Rusty Antenna' -Kind item -Anchor 'Rotten Tomato'
pwsh ./scripts/wiki.ps1 create 'Rusty Antenna' -Kind item -Summary "Create Rusty Antenna page"
pwsh ./scripts/wiki.ps1 file-info -Name 'Rusty Antenna.png'
pwsh ./scripts/wiki.ps1 upload -Path .\images\Rusty_Antenna.png -Conflict rename -Summary "Add Rusty Antenna icon"
pwsh ./scripts/wiki.ps1 upload-many -Files .\a.png,.\b.png -Conflict rename -Summary "Add item icons"
pwsh ./scripts/wiki.ps1 update-file -Name 'Rusty Antenna.png' -DescriptionPath .\file-page.wikitext -Summary "Document the icon source"
```

`get` and `download` report the revision ID. Replace `12345` above with that
ID to protect the draft's baseline. `diff` compares with the current live page;
`preview` renders the draft without saving. `publish` re-fetches the page,
checks `-Base` if supplied, then sends the fetched revision and timestamp to
the server for a second conflict check. Without `-Base`, it only detects
changes made after its own fetch. `-Force` bypasses the supplied baseline
mismatch; it keeps the server's concurrent-edit protection.

`get-entry`, `preview-entry`, and `edit-entry` operate on exactly one named
entry in `Template:Character Data`, `Template:Item Data`, `Template:Weapon Data`,
`Template:Enemy Data`, `Template:Boss Data`, or `Template:Elite Data`.
`get-entry` prints the entry and the page revision ID.
`preview-entry` requires that revision as `-Base`, replaces only that entry in
memory, and returns the diff plus the rendered preview. `edit-entry` performs
the same single-entry replacement, refuses to continue if the live revision
moved, saves with that `baserevid`, and re-reads the page to verify the new
revision and content. The replacement file must contain exactly one top-level
entry with the same key. `-Text` can supply the replacement inline instead of
`-Path`.

`preview-add-entry` and `add-entry` insert one new entry just before the
template's top-level `#default` branch. They refuse a key that already exists
and require the same revision guard as `edit-entry`.

`preview-section` and `edit-section` replace the body of one uniquely named
`== Heading ==` on an article while keeping its heading and every other
section. A parent section includes its subsections, matching MediaWiki's own
section editing; target the deepest heading you mean to change.

`preview-row` and `add-row` insert one `{{TableRowItem|Name}}`,
`{{TableRowWeapon|Name}}`, or `{{TableRowCharacter|Name}}` into the matching
`Items`, `Weapons`, or `Characters` index page before an existing anchor row.

`create` makes a page that does not exist, using `createonly`; it refuses to
overwrite an existing page. Without `-Path` or `-Text` it fills the page-family
starter for `-Kind` (`item`, `weapon`, `character`, `enemy`, `elite`, `boss`).

`plan-entry` prints the ordered `create-page` → `add-data-entry` →
`insert-index-row` plan for a new item, weapon, or character. It changes
nothing; run each step as its own previewed, revision-checked edit.

## File uploads

`file-info` reads one File: page (size, sha1, uploader, timestamp, URL) and
changes nothing. `upload` sends one local image; `upload-many` repeats it for
every path in `-Files` and keeps going after a failure, reporting each result
and exiting non-zero if any file failed. `update-file` replaces a File: page's
description wikitext.

Every upload never retries automatically. It checks the wiki's
`maxuploadsize`, then re-reads the saved file and compares its sha1 and size
with the local bytes; a mismatch is reported as a failure, not a success.
Files larger than `-ChunkSize` (default 4 MiB) upload in stashed chunks and
finish with the returned file key.

Same-name conflicts are explicit:

| `-Conflict` | Behavior |
| :--- | :--- |
| `fail` (default) | Stop before writing if `File:Name` exists. |
| `skip` | Keep the existing file and report it as skipped. |
| `overwrite` | Replace it; requires `-Summary` and `-IgnoreWarnings`. |
| `rename` | Upload as `Name (AzSkills).ext`, then `Name (AzSkills 2).ext`, and so on. |

Even with a free-looking name, the wiki can answer with an `exists` warning
(for example after normalization or a raced upload). Then `rename` retries the
next free name, `skip` reports the existing file, and `fail` stops with hints.
`-IgnoreWarnings` re-submits that warned upload with its file key; it is only
for a reviewed replacement. `-Name` sets the target file name (repeat it once
per file in `-Files` for `upload-many`), and `-Text`/`-DescriptionPath` supply
the new File: page wikitext applied after the verified upload.

## Per-entry updates for data pages

`Template:Character Data`, `Template:Item Data`, `Template:Weapon Data`,
`Template:Enemy Data`, `Template:Boss Data`, and `Template:Elite Data` hold many
independent entries in one page. Do not assemble a table or a full replacement
page and write it in one save: one mistake then overwrites every other entry.
Update one entry at a time instead:

1. `get-entry` the target key and record the revision ID.
2. Change only that entry's wikitext and keep its key and structure.
3. `preview-entry` with the recorded revision and inspect the diff and render.
4. Obtain approval for that one change, then `edit-entry` with the same
   revision and a summary naming the entry.
5. Re-read the entry (or `get`) and confirm the new revision and content
   before starting the next entry. If the revision moved, re-read and redo
   the entry against the new revision.

Repeat the cycle for each entry. Several entries are several saves, never one
combined table write.

## New entry across pages

A new item, weapon, or character touches several pages. `plan-entry` lists the
steps; run each as its own save and re-read it before starting the next:

1. `create` the article page (`createonly`, refuses to overwrite).
2. `add-entry` the data-template entry.
3. `add-row` the index-page row.
4. Upload the page image separately after verifying its filename and source.

If any step fails or its revision moved, stop and review instead of continuing.

## Draft-to-publish loop

1. `get` or `download` the page and record its revision ID.
2. Edit the local wikitext, changing only the requested template,
   parameter, or prose.
3. `diff` old and new source; check templates, tables, links, categories,
   navigation, units, signs, and version scope.
4. `preview` and inspect tables, icons, tabs, and notices. Preview is not a
   saved edit.
5. Ask the user for explicit approval of the exact diff and summary.
6. `publish` with a meaningful summary and `-Base` from step 1. It checks the
   base revision, saves, and verifies the returned revision and content.
7. Re-read with `get` and confirm the new revision ID and content. On a
   conflict, stop and reconcile instead of retrying blindly.

## Guardrails

- Default to reading and drafting; never publish without an explicit request.
- Always write an edit summary that states what changed and why.
- Treat a lost session, a redirect, or a truncated response as unknown, not
  as a successful edit; verify with a fresh read.
- Report success only after the API returns the new revision and the re-read
  matches the intended content.
- Read requests retry transient transport failures up to three times. Login
  and edit submissions are never retried automatically. If an edit response
  is lost, read the live page before retrying.
- Uploads are writes: read `file-info` before replacing an existing file,
  keep a summary that says what changed and why, and never use
  `-IgnoreWarnings` without reviewing the existing file.
