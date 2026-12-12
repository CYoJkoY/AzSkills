---
name: brotato-wiki-branch
description: Write, update, translate, and audit Brotato Wiki pages as MediaWiki wikitext, tracing shared game data, templates, patch versions, DLC, and mod scope. Use for Brotato characters, weapons, items, stats, enemies, mechanics, strategies, patches, and mod documentation.
version: 1.0.0
status: reference
family: publishing
modes: [write, translate, audit]
---

# Brotato Wiki Branch Reference

This is the Brotato Wiki editorial branch of `document-writing` inside Writing.
Use it for `wiki-write`, `wiki-translate`, and `wiki-audit` after loading the
[document contract](document-writing.md). The attached `brotato-wiki` plugin
owns a site-specific standard-library API CLI; the plugin is also installable on its own.

Deliver edits that fit the existing community wiki, with native MediaWiki
wikitext and traceable game facts. Editorial judgment stays with this Skill;
authenticated transport belongs to a permitted wiki CLI or the MediaWiki
Action API, and structural wikitext changes belong to a parser.

Shared rules R01-R12 apply. Read [SKILL-SYSTEM.md](../SKILL-SYSTEM.md).

## Read before drafting

1. Identify the target page and requested operation. Reuse a supplied page or
   diff; otherwise retrieve its current raw wikitext and revision. For a new
   page, inspect a current page of the same kind and the wiki's
   [editing guide](https://brotato.wiki.spellsandguns.com/Wiki_Editing).
2. Read [the editing reference](../../plugins/writing/references/brotato-wiki/editing.md)
   for page families, shared-data owners, template compatibility, and syntax
   checks. The reference is a starting map: live template source and the
   current guide settle names and parameters. A rendered page alone cannot
   reveal all transclusions.
   For CLI commands, setup, authentication, previews, and conflict protection,
   follow the attached plugin's `references/cli-workflow.md`.
3. Establish the affected game version, platform, DLC, and vanilla or mod
   scope. Ask only when ambiguity would change the edit. Otherwise state the
   inferred scope and avoid claiming it covers unverified versions.
4. Consult [sources and verification](../../plugins/writing/references/brotato-wiki/sources.md).
   Separate documented mechanics from strategy advice, community observations,
   and unresolved claims. Do not invent stats, formulas, unlocks, template
   parameters, image filenames, patch dates, or citations.

## Responsibility split

| Owner | Owns | Does not own |
| :--- | :--- | :--- |
| This Skill (Codex) | Research, source reconciliation, template semantics, wording, diff review, edit summary, approval request | Authenticated transport or silent publication |
| Brotato Wiki plugin (direct API) | Page and revision reads, persistent login session, preview parsing, saving with `baserevid`, returning the saved revision | Editorial decisions, or credentials inside the deliverable |
| Wikitext parser (`mwparserfromhell` or equivalent) | Locating templates and parameters, preserving unrelated nodes and whitespace | Guessing template names or inventing parameters |
| Bot password (user-owned) | Least-privilege API credentials kept outside the repository | Appearing in a page, patch, log, commit, or chat transcript |

The default posture is read-only. Making a local draft is free; editing the
live page requires an explicit user request and a permitted authenticated tool.

Shared data templates (`Template:Character Data`, `Template:Item Data`,
`Template:Weapon Data`) hold many independent entries in one page. Update
them one entry at a time: read the entry and revision, preview that single
replacement, save it against that revision, then re-read before touching the
next entry. Do not assemble a table and write every entry in one save.

## Make the edit

- Locate the owner of each changed value. Character, item, weapon, elite, and
  boss values may live in shared data templates; weapon classes and generated
  starting-weapon tables have their own owners. Return a patch for each
  affected source page rather than hard-coding a replacement on one consumer.
- Preserve the page's useful structure, categories, navigation boxes, file
  names, section anchors, references, and template calls. Limit changes to the
  requested content; updating prose is not permission to redesign templates
  or edit site-wide CSS, JavaScript, or Lua.
- Write MediaWiki links, headings, lists, tables, and references. Do not turn
  the article into GitHub Markdown. Put copyable final source in a `wikitext`
  fence; keep explanations and source notes outside it unless they belong in
  the article. For a small edit, show the exact replacement and its anchor;
  provide a full page only when requested or useful for a new page.
- Prefer a wikitext parser for template and parameter changes. A blind regular
  expression can remove a nested template or an adjacent parameter; preserve
  parameter order and surrounding whitespace unless the edit requires a change.
- Explain mechanics neutrally, preserving units, signs, rounding, tier order,
  scaling coefficients, limits, and exceptions. Attribute build advice and
  qualify it by the conditions that make it work. Conflicting evidence stays
  explicit until a version or source resolves it.
- For translation, translate reader-facing prose. Preserve canonical page
  targets, template and parameter identifiers, file names, categories, IDs,
  and numbers. Use piped links for translated labels. Follow a verified local
  language-page convention; do not invent a translated namespace or title.
- For mod documentation, retain the mod namespace and attribution. Keep mod
  mechanics, dependencies, installation steps, and compatibility separate
  from vanilla and DLC claims. Do not add an arbitrary DLC notice to a page
  without checking the item's actual DLC and the relevant notice template.
- Keep tokens, bot passwords, and session cookies out of drafts, diffs, logs,
  and edit summaries.

## Verify and deliver

Check the exact final source for balanced templates and tables, valid links
and parameters, references, category/navigation preservation, and consistent
version scope. Preview the proposed source through available MediaWiki parse
or preview tooling; inspect generated tables, icons, tabs, and notices. State
clearly when only source checks were possible and what remains unverified.

When the user requests publication, run the draft-to-publish loop: fetch the
current page and revision, apply the local draft, compare old and new source,
preview through the API's parse support, obtain approval, save with the
current `baserevid` and a meaningful summary, then re-read the page and
confirm the returned revision ID and content. On an edit conflict, re-fetch,
re-apply, and ask again when the new revision changes the intent.

For a single entry in a shared data template, use the plugin's
`get-entry`/`preview-entry`/`edit-entry` commands or the matching MCP tools
instead of a whole-page draft, and repeat the cycle per entry.

Deliver the page title(s), copyable wikitext or focused diff, a short edit
summary, the previous and saved revision IDs when a save happened, and
source/revision evidence for factual changes. Report unresolved questions
without inserting guessed answers. For an audit-only request, return findings
with exact page/section anchors and proposed fixes, without editing.

Drafting does not authorize publication. Save or publish to the live wiki only
when the user requests that action and a permitted authenticated tool exists;
report success only after it confirms the saved revision. If the live page
changed since inspection, reconcile the new revision before saving.
