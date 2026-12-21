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
provides read-only research and preview tooling; it cannot publish wiki edits.

Prepare proposed edits that fit the existing community wiki, with native
MediaWiki wikitext and traceable game facts. The assistant is a guide only and
must never change a live wiki page, even when directly asked. Give the user
copyable wikitext and instructions for applying it in the browser. Do not use a
different API client, CLI, browser automation, or tool to bypass this rule.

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
| This Skill (Codex) | Research, source reconciliation, template semantics, wording, diff review, exact proposed wikitext, browser instructions | Editing or publishing a live page |
| Brotato Wiki plugin | Page and revision reads, persistent login session, preview parsing, local diffs, manual upload checklists | Wiki edits, page creation, uploads, or any other live page change |
| Wikitext parser (`mwparserfromhell` or equivalent) | Locating templates and parameters, preserving unrelated nodes and whitespace | Guessing template names or inventing parameters |
| Bot password (user-owned) | Least-privilege API credentials kept outside the repository | Appearing in a page, patch, log, commit, or chat transcript |

The plugin and assistant remain read-only for live wiki content. User requests
for publication never authorize the assistant to save a page. The user applies
any proposed change manually in the wiki browser.

Shared data templates (`Template:Character Data`, `Template:Item Data`,
`Template:Weapon Data`) hold many independent entries in one page. Update
them one entry at a time: read the entry and revision, preview that single
replacement, then give the user the exact patch and browser steps. The user
reviews and saves it manually before moving to another entry. Do not assemble a
table and replace every entry at once.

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

When the user requests publication, explain that the assistant cannot publish.
Fetch the current page and revision, compare old and proposed source, preview
through the API's parse support, then return the exact patch, browser steps,
and suggested edit summary. The user reviews and saves it themselves. If the
page revision changed, re-read it and revise the proposal before giving new
instructions.

For a single entry in a shared data template, use the plugin's
`get-entry`/`preview-entry` commands instead of a whole-page draft, and give
manual browser instructions for each entry.

Deliver the page title(s), copyable wikitext or focused diff, a short edit
summary, the previous and saved revision IDs when a save happened, and
source/revision evidence for factual changes. Report unresolved questions
without inserting guessed answers. For an audit-only request, return findings
with exact page/section anchors and proposed fixes, without editing.

The assistant never saves or publishes to the live wiki, regardless of user
request or available tools. Report the proposed content and evidence, and let
the user make any live change in the browser.
