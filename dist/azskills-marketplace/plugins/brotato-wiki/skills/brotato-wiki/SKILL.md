---
name: brotato-wiki
description: Write, update, translate, or audit pages for the community Brotato Wiki at brotato.wiki.spellsandguns.com. Use for Brotato characters, weapons, items, stats, enemies, mechanics, strategies, patches, DLC, and mod documentation that must follow its MediaWiki templates and shared data. A self-contained Writing companion.
---

# Brotato Wiki

Deliver edits that fit the existing community wiki, with native MediaWiki
wikitext and traceable game facts. This is a separately installable affiliate
of Writing; no parent plugin, account, or publishing integration is required.

## Read before drafting

1. Identify the target page and requested operation. Reuse a supplied page or
   diff; otherwise retrieve its current raw wikitext and revision. For a new
   page, inspect a current page of the same kind and the wiki's
   [editing guide](https://brotato.wiki.spellsandguns.com/Wiki_Editing).
2. Read [the editing reference](../../references/editing.md) for page families,
   shared-data owners, template compatibility, and syntax checks. The reference
   is a starting map: live template source and the current guide settle names
   and parameters. A rendered page alone cannot reveal all transclusions.
3. Establish the affected game version, platform, DLC, and vanilla or mod
   scope. Ask only when ambiguity would change the edit. Otherwise state the
   inferred scope and avoid claiming it covers unverified versions.
4. Consult [sources and verification](../../references/sources.md). Separate
   documented mechanics from strategy advice, community observations, and
   unresolved claims. Do not invent stats, formulas, unlocks, template
   parameters, image filenames, patch dates, or citations.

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

## Verify and deliver

Check the exact final source for balanced templates and tables, valid links
and parameters, references, category/navigation preservation, and consistent
version scope. Preview the proposed source through available MediaWiki parse
or preview tooling; inspect generated tables, icons, tabs, and notices. State
clearly when only source checks were possible and what remains unverified.

Deliver the page title(s), copyable wikitext or focused diff, a short edit
summary, and source/revision evidence for factual changes. Report unresolved
questions without inserting guessed answers. For an audit-only request, return
findings with exact page/section anchors and proposed fixes, without editing.

Drafting does not authorize publication. Save or publish to the live wiki only
when the user requests that action and a permitted authenticated tool exists;
report success only after it confirms the saved revision. If the live page
changed since inspection, reconcile the new revision before saving.
