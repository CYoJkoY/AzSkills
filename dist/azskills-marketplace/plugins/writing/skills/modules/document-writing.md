---
name: document-writing
description: Write, translate, and audit GitHub READMEs, Steam Workshop descriptions, Brotato Wiki pages, and medical manuscripts. Covers README architecture and icons, Steam BBCode, MediaWiki shared data and DLC scope, bilingual delivery, IMRAD sections, reporting guidelines, and format-specific verification.
version: 3.2.0
status: module
family: publishing
modes: [readme, readme-rewrite, readme-audit, steam-player, steam-developer, steam-audit, wiki-write, wiki-translate, wiki-audit, manuscript-write, manuscript-audit, manuscript-revise]
---

# Document Writing

Create a publication-ready document for its target surface.
This module owns evidence-first information architecture, document-specific
formatting, bilingual delivery, and rendered QA. It has four branches:

1. **README** - GitHub Markdown with semantic heading icons, stable anchors,
   verified links, and theme-safe visual assets.
2. **Steam Workshop** - Steam-compatible BBCode with player-facing or
   developer-facing page models and independent bilingual deliverables.
3. **Brotato Wiki** - MediaWiki wikitext for the community Brotato Wiki, with
   Brotato Wiki API CLI transport, shared-data ownership, template compatibility,
   and version/DLC/mod scope.
4. **Medical manuscript** - IMRAD journal prose for clinical and biomedical
   research, with reporting-guideline coverage and evidence-bounded claims.

Shared rules R01-R12 apply. Read [SKILL-SYSTEM.md](../SKILL-SYSTEM.md);
visual extensions are in [design-intelligence.md](../../docs/design-intelligence.md).

## Contract

- Use when: a task creates, rewrites, or audits a GitHub README, a Steam
  Workshop description, a Mod Store page, or a Brotato Wiki page; translates
  Brotato Wiki prose; or drafts, audits, or revises a medical manuscript.
- Do not use when: the task is a general web page (`ui-design`), a standalone
  translation batch (`localization`), identity work (`logo-generator`), or
  statistical analysis and figure production owned by other Skills.
- Owns: evidence collection, information architecture, branch-specific
  formatting, bilingual separation, images, links, manuscript structure,
  reporting-guideline coverage, and final syntax lint.
- Inputs: repository tree, release metadata, existing docs, screenshots,
  assets, license, support destinations, target language(s), and wiki source
  revisions with game version, platform, DLC, and mod scope when applicable;
  for manuscripts, the study design, data and tables, target journal,
  reporting guideline, and existing draft or reviewer comments.
- Outputs: publication-ready Markdown, BBCode, MediaWiki wikitext, or
  manuscript Markdown, SVG assets when applicable, navigation, and
  verification evidence.
- Compose with: `ui-design` for rendered custom pages; `logo-generator` for
  identity marks.
- Gates: every fact is sourced; links, anchors, and format-specific syntax are
  valid; branch-specific assets and syntax pass their final checks; manuscript
  numbers match their tables and claims stay inside the evidence.

## Modes

| Branch | Mode | Use when | Workflow | Output |
| :--- | :--- | :--- | :--- | :--- |
| README | `readme` | New repository landing page | Evidence, IA, visual thesis, assets, QA | README and assets |
| README | `readme-rewrite` | Existing README needs restructuring | Audit, preserve evidence, rewrite, QA | Revised README |
| README | `readme-audit` | Read-only review | Evidence, structure, links, render | Ranked findings |
| Steam | `steam-player` | The Mod is consumed by players | Research, page model, copy, images, lint | Player-facing description |
| Steam | `steam-developer` | The Mod is a framework or dependency | Research, mechanism, install, compatibility, lint | Developer-facing description |
| Steam | `steam-audit` | Existing Workshop copy needs review | Parse, fact-check, syntax lint, rank | Findings and corrected copy |
| Wiki | `wiki-write` | New or existing Brotato Wiki content needs an edit | Trace source owners, verify scope, draft, preview | Wikitext or focused diff and edit summary |
| Wiki | `wiki-translate` | Brotato Wiki prose needs translation | Verify language convention, translate prose, preserve identifiers | Translated wikitext and evidence |
| Wiki | `wiki-audit` | Read-only Brotato Wiki review | Inspect source, templates, shared data, and preview | Findings with page/section anchors |
| Manuscript | `manuscript-write` | A medical paper or IMRAD section needs drafting | Intake, outline, tables/figures, IMRAD order, integrity pass | Submission-oriented manuscript draft |
| Manuscript | `manuscript-audit` | A draft needs item-by-item reporting review | Detect study type, select guideline, score items, rank gaps | Guideline coverage report and fixes |
| Manuscript | `manuscript-revise` | Reviewer comments need a response and revision | Classify, triage, plan, redraft, reply point by point | Revised text and response letter |

### Branch selection

| Branch | Use when | Output format |
| :--- | :--- | :--- |
| README | GitHub repository landing page or major section | GitHub Markdown |
| Steam Workshop | Steam Workshop or Mod Store description | Steam BBCode |
| Brotato Wiki | Community Brotato Wiki page, template, or translation | MediaWiki wikitext |
| Manuscript | Journal manuscript, IMRAD section, or reviewer response | Structured Markdown prose |

### README branch

1. Build the evidence inventory from the repository before writing.
2. Lock the output language and use it consistently.
3. Design the information architecture: identity, quick start, proof,
   capabilities, installation, usage, compatibility, support.
4. Establish the visual thesis and build heading icons from an owned icon set.
5. Use explicit anchors and verified links.
6. Render and verify in light and dark themes at narrow width.

### Steam Workshop branch

1. Research repository, release notes, installation docs, and actual Mod behavior.
2. Choose the page model: player-facing or developer-facing.
3. Write the first screen with concrete outcomes and first action.
4. Use Steam-compatible BBCode only; never Markdown.
5. Structure the page with `[h1]`, `[h2]`, `[b]`, `[list]`, `[url]`, `[img]`.
6. Deliver bilingual output as two independent, complete descriptions.
7. Run final lint: balanced tags, no Markdown, no placeholders, sourced claims.

### Brotato Wiki branch

1. Inspect the current page revision, raw templates, and shared-data owners.
2. Establish game version, platform, DLC, and vanilla or mod scope.
3. Load the attached `brotato-wiki` plugin for API CLI reads, previews,
   diffs, and revision-safe saves. Follow its workflow for MediaWiki transport
   and the [Brotato Wiki branch contract](brotato-wiki.md) for editorial work.
4. Preview the final source and affected consumers with the plugin CLI.
5. Deliver page titles, source patches, an edit summary, and revision evidence.
   Publish only when the user requests it and a permitted authenticated tool
   is available; report success only after the tool confirms the saved revision.

### Medical manuscript branch

1. Run intake before writing: study design, research question, data and
   tables, target journal constraints, paper type, and the reporting
   guideline. Ask only when a missing answer would change the draft.
2. Lock the outline with section word budgets, then plan tables and figures
   before prose so the narrative serves the data.
3. Draft in IMRAD order - Methods, Results, Discussion, then Introduction and
   Abstract - because the framing sections depend on what was found.
4. Keep every sentence traceable: numbers match table cells, citations are
   real or an explicit placeholder, and claims stay inside the design.
5. Run the integrity pass on the exact final text: reporting coverage,
   numeric consistency, citation resolution, and claim calibration.
6. Deliver the manuscript, the coverage note, and the list of items still
   needed from the authors.

## Workflow

1. Select the branch from the target surface (GitHub README, Steam Workshop, Brotato Wiki, or medical manuscript).
2. Run the branch workflow from the Modes table above.
3. Verify all links, anchors, images, and facts before delivery.
4. For bilingual delivery, produce two independent complete documents.
5. Run the branch-specific lint on the exact final text.

## Branch references

The detailed branch contracts remain subordinate references:

- README: [README workflow](readme-craft.md), including heading icon policy, external-repository conventions, stable anchors, support destinations, and rendered QA.
- Steam Workshop: [Steam workflow](steam-mod-page.md), including player and developer page models, conservative BBCode, bilingual delivery, changelog, support, and syntax lint.
- Brotato Wiki: [Brotato Wiki workflow](brotato-wiki.md), including MediaWiki source ownership, template compatibility, translation rules, and version/DLC/mod scope. The attached `brotato-wiki` plugin owns the site-specific API transport and persistent login session.
- Medical manuscript: [Medical manuscript workflow](medical-manuscript.md), including IMRAD drafting, reporting-guideline selection, reviewer response, and medical English precision.

Apply only the gates for the selected branch. README work does not require Steam
BBCode checks, and Steam work does not require README icon or theme checks.
Wiki work uses MediaWiki syntax and template/consumer checks; it does not require
README icons, Steam BBCode, or a repository landing-page structure.
Manuscript work uses IMRAD prose and reporting-guideline checks; it does not
require README icons, Steam BBCode, or wiki template checks.
Use the existing document language unless the user requests a new language;
bilingual output is required only when requested.

## Quality gates

- [ ] The first screen states what the project is, who it is for, and the first action.
- [ ] Every feature, version, benchmark, and compatibility claim is sourced.
- [ ] README output uses consistent language and owned semantic heading icons.
- [ ] Every anchor, external link, and image path resolves.
- [ ] SVG assets render in light and dark themes at intended sizes.
- [ ] Steam output contains no Markdown formatting; BBCode tags are balanced.
- [ ] Wiki output preserves shared-data owners, templates, identifiers, categories,
  and version/DLC/mod scope; preview evidence or remaining checks are stated.
- [ ] Manuscript numbers match their tables, and every claim is bounded by the
  study design and the evidence reported.
- [ ] The applicable reporting guideline is named, and missing items are listed
  as author inputs rather than invented.
- [ ] No citation, statistic, ethics identifier, or registration number is
  fabricated; unresolved citations are visible placeholders.
- [ ] Chinese and English deliverables are independent and complete.
- [ ] Support and contact sections use real destinations only.
- [ ] The final lint passed on the exact output text.

## Output contract

```text
Branch (README, Steam Workshop, Brotato Wiki, or Medical manuscript):
Information architecture:
Format-specific output (Markdown, BBCode, MediaWiki wikitext, or manuscript prose):
Assets created or changed:
Evidence and source links:
Link and syntax verification:
Manuscript coverage note (when applicable):
Bilingual deliverables (when applicable):
Unverified items:
```

## References

- [README workflow](readme-craft.md) - README architecture, icon policy, anchors, links, and QA.
- [Steam workflow](steam-mod-page.md) - Steam Workshop page patterns, BBCode nesting, bilingual delivery, and lint.
- [Brotato Wiki workflow](brotato-wiki.md) - MediaWiki page families, shared-data owners, translation, and source verification; transport lives in the attached `brotato-wiki` plugin.
- [Medical manuscript workflow](medical-manuscript.md) - IMRAD drafting, reporting guidelines, reviewer response, and medical English precision.
