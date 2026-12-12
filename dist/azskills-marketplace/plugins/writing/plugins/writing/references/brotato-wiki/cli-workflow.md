# Brotato Wiki CLI workflow

The Brotato Wiki at `https://brotato.wiki.spellsandguns.com/` is MediaWiki, so
the terminal path is `api.php` plus a thin command wrapper, not a browser.
Codex keeps the editorial decisions; the CLI moves text in and out; a parser
changes wikitext structurally. This is the recommended architecture, not a
shipped tool: confirm each command against the live site before relying on it.

## Responsibility split

| Stage | Owner | Output |
| :--- | :--- | :--- |
| Research and source reconciliation | Codex | Facts with page/revision or patch evidence |
| Editorial decisions and wording | Codex | Draft wikitext, edit summary, diff review |
| Page and revision reads | CLI or Action API | Raw wikitext, revision ID, timestamp |
| Structural edit | Wikitext parser | Minimal patch that preserves unrelated nodes |
| Preview | Action API `action=parse` | Rendered HTML for inspection, no save |
| Save | Action API `action=edit` with `baserevid` | New revision ID or conflict error |
| Credentials | User-owned bot password | Stored outside the repository |

## Capability check

Read-only API access is the first test. Run it in PowerShell 7:

```powershell
$api = "https://brotato.wiki.spellsandguns.com/api.php"
curl.exe -sS "$api?action=query&meta=siteinfo&siprop=general&format=json"
curl.exe -sS -G $api `
  --data-urlencode "action=query" `
  --data-urlencode "prop=revisions" `
  --data-urlencode "titles=Weapons" `
  --data-urlencode "rvslots=main" `
  --data-urlencode "rvprop=ids|timestamp|content" `
  --data-urlencode "format=json" `
  --data-urlencode "formatversion=2"
```

A JSON reply proves reads work. It does not prove that writes are allowed; a
failed request is not evidence that a page does not exist. Record the revision
ID and timestamp beside the source you quote.

## Credentials

Use a bot password from `Special:BotPasswords`, not the account password, and
grant only what the task needs: read, edit existing pages, and create pages
only when required. Keep the login name (`User@Label`) and secret in an
environment variable or a local untracked file. Never place them in a page,
draft, diff, log, commit, or chat transcript. Log in through `action=login`
and reuse the session cookie for the run.

## Command surface

A wrapper keeps Codex from hand-rolling curl each time. A minimal set is
enough:

| Command | Purpose |
| :--- | :--- |
| `wiki search <text>` | Find candidate page titles |
| `wiki get <title>` | Print wikitext with revision ID and timestamp |
| `wiki history <title>` | List recent revisions and summaries |
| `wiki templates <title>` | List transcluded templates |
| `wiki download <title> [file]` | Save the current source to a local draft |
| `wiki diff <title> [file]` | Compare a local draft with the live source |
| `wiki preview <title> [file]` | Render a draft through `action=parse` |
| `wiki publish <title> [file] --summary <text> --base <revid>` | Save with conflict protection |

`Pywikibot` is a mature option for the transport layer and `mwparserfromhell`
for the structural edits; a small script over `api.php` is enough for a single
edit. The tool choice does not change the responsibilities above.

## Draft-to-publish loop

1. Fetch the page and record its revision ID.
2. Edit a local copy with a parser, changing only the requested template,
   parameter, or prose.
3. Diff old and new source; check templates, tables, links, categories,
   navigation, units, signs, and version scope.
4. Preview through `action=parse` and inspect tables, icons, tabs, and
   notices. Preview is not a saved edit.
5. Ask the user for explicit approval of the exact diff and summary.
6. Re-fetch immediately before saving. If the revision moved, re-apply the
   draft to the new source and review again.
7. Save with `action=edit`, `baserevid` set to the fetched revision, and a
   meaningful summary such as `Fix weapon damage value; source: patch 1.3.0`.
8. Re-read the page and confirm the returned new revision ID and content. If
   the API reports an edit conflict, stop and reconcile instead of retrying
   blindly.

## Guardrails

- Default to reading and drafting; never publish without an explicit request.
- Always send `baserevid` so a save cannot silently overwrite another editor.
- Always write an edit summary that states what changed and why.
- Treat a lost session, a redirect, or a truncated response as unknown, not
  as a successful edit; verify with a fresh read.
- Report success only after the API returns the new revision and the re-read
  matches the intended content.
