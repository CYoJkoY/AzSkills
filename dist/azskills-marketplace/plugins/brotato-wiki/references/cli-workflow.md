# Brotato Wiki CLI workflow

The Brotato Wiki at `https://brotato.wiki.spellsandguns.com/` is MediaWiki
1.43. The transport is the locally installed Pywikibot package driven by
`scripts/wiki.ps1`; Codex keeps the editorial decisions. Every command except
`publish` is read-only, and `publish` refuses to save without an approved
summary and the fetched base revision.

## Responsibility split

| Stage | Owner | Output |
| :--- | :--- | :--- |
| Research and source reconciliation | Codex (Writing contract) | Facts with page/revision or patch evidence |
| Editorial decisions and wording | Codex (Writing contract) | Draft wikitext, edit summary, diff review |
| Page and revision reads | Pywikibot CLI | Raw wikitext, revision ID, timestamp |
| Structural edit | Wikitext parser (`mwparserfromhell` ships with Pywikibot) | Minimal patch that preserves unrelated nodes |
| Preview | Pywikibot CLI (`action=parse`) | Rendered HTML for inspection, no save |
| Save | Pywikibot CLI with `basetimestamp` and a base-revision check | New revision ID or conflict error |
| Credentials | User-owned bot password | Stored outside the repository |

## Setup and credential check

The wrapper calls `pywikibot.Site(url=...)` with the API endpoint, so
Pywikibot derives an `AutoFamily` for the site and no `families/` file or
`user-config.py` is needed for reads.

For writes, create a BotPassword in the wiki account settings with only the
rights you need. Then run the interactive setup from the plugin root:

```powershell
pwsh ./scripts/wiki.ps1 config
```

Enter the BotPasswords login name (`User@Label`) and bot password when
prompted. The password prompt is masked. The CLI stores both values in your
Windows user environment and immediately runs the non-writing check. Existing
`BROTATO_WIKI_USER` and `BROTATO_WIKI_PASSWORD` variables continue to work;
`config` updates them for this shell and future user sessions.

Run the check again at any time:

```powershell
pwsh ./scripts/wiki.ps1 check
```

It reports the Python and Pywikibot versions, wiki API connectivity, login
identity, `edit` right, and `createpage` right. It authenticates with the API
but never changes a page. A successful check confirms the account can edit
existing pages; page creation is only available when `createpage` is also
shown as `yes`.

Never place credentials in a page, draft, diff, log, commit, or chat
transcript. Grant only read, edit existing pages, and create pages when
required. Windows user environment variables are available to processes
running as your account, so use a dedicated BotPassword rather than your
account password.

Pywikibot may create `apicache/` and `throttle.ctrl` in the working
directory. They are runtime artifacts; keep them out of commits.

## Commands

Run from the plugin root:

```powershell
pwsh ./scripts/wiki.ps1 info
pwsh ./scripts/wiki.ps1 check
pwsh ./scripts/wiki.ps1 search "Search text"
pwsh ./scripts/wiki.ps1 get Weapons
pwsh ./scripts/wiki.ps1 history Weapons --limit 10
pwsh ./scripts/wiki.ps1 templates Weapons
pwsh ./scripts/wiki.ps1 download Weapons .\drafts\Weapons.wikitext
pwsh ./scripts/wiki.ps1 diff Weapons .\drafts\Weapons.wikitext
pwsh ./scripts/wiki.ps1 preview Weapons .\drafts\Weapons.wikitext
pwsh ./scripts/wiki.ps1 publish Weapons .\drafts\Weapons.wikitext --summary "Fix damage value; source: patch 1.3.0"
```

`get`, `download`, `diff`, `preview`, and `publish` print or use the current
revision ID. `publish` re-fetches the page immediately before saving and
aborts when the revision moved since the draft's base, so another editor's
change cannot be silently overwritten.

## Draft-to-publish loop

1. `get` or `download` the page and record its revision ID.
2. Edit the local copy with a parser, changing only the requested template,
   parameter, or prose.
3. `diff` old and new source; check templates, tables, links, categories,
   navigation, units, signs, and version scope.
4. `preview` and inspect tables, icons, tabs, and notices. Preview is not a
   saved edit.
5. Ask the user for explicit approval of the exact diff and summary.
6. `publish` with a meaningful summary. It re-checks the base revision, saves,
   and prints the returned revision ID.
7. Re-read with `get` and confirm the new revision ID and content. On a
   conflict, stop and reconcile instead of retrying blindly.

## Guardrails

- Default to reading and drafting; never publish without an explicit request.
- Always write an edit summary that states what changed and why.
- Treat a lost session, a redirect, or a truncated response as unknown, not
  as a successful edit; verify with a fresh read.
- Report success only after the API returns the new revision and the re-read
  matches the intended content.
