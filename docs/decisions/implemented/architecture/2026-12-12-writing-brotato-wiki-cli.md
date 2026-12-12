# Agent Note: Brotato Wiki CLI responsibility split

Status: implemented

## Problem

The Brotato Wiki branch of Writing knew how to read and edit MediaWiki source,
but it did not say who moves the text. A user supplied a plan to drive the wiki
from the terminal through `api.php` and a command wrapper instead of a browser
GUI. Without an explicit split, Codex could blur editorial judgment with
authenticated transport, hand-roll fragile curl edits, or treat a draft as
permission to publish.

## Decision

Add a responsibility split to `skills/modules/brotato-wiki.md`: Codex owns
research, wording, diff review, and the approval request; a permitted wiki CLI
or the MediaWiki Action API owns authenticated reads, preview, and saves; a
wikitext parser owns structural edits; the user's bot password stays outside the
repository. The default stays read-only, and publication follows a
draft-to-publish loop that fetches the current revision, previews through
`action=parse`, saves with `baserevid`, and re-reads to confirm the new revision.

The procedure lives in a new subordinate reference,
`plugins/writing/references/brotato-wiki/cli-workflow.md`, so the contract keeps
its decision summary and the branch stays under the module line budget. Writing
gets a patch version bump so installed caches refresh; every other plugin keeps
its version.

## Alternatives considered

- Ship a ready-made `wiki` CLI: faster to start, but it would add a maintained
  tool, dependencies, and credential handling to a writing plugin, and the
  transport choice differs per user.
- Keep the browser/GUI route: familiar, but slower, less reproducible, and
  harder to diff or review than wikitext in a terminal.
- Put the whole procedure in the module contract: simpler file count, but it
  would push the contract toward its 280-line limit and mix detail with the
  decision summary.

## Consequences

Wiki work now has an explicit owner for each step and a safe publish sequence.
The API commands are examples to confirm against the live site, not a shipped
tool, so the branch still states that only source checks may be possible.
Packaging regression asserts that `cli-workflow.md` ships with Writing. Full
verification uses the repository's `npm run check`.
