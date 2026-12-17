---
name: ppt
description: Create, revise, or review editable PowerPoint/PPTX decks, paper presentations, literature reports, thesis defenses, and scientific print posters from papers, data, or existing templates. Use for evidence-grounded slide planning, native-object production, template fidelity, speaker notes, and final-file render QA; not standalone paper writing or HTML-only decks.
---

# PPT

Make the argument inspectable and the file useful after the talk. This is a
standalone specialist affiliated with `visual-production`: the umbrella owns
the overall brief, story, visual direction, and delivery quality; PPT owns the
page plan, evidence records, editable production, and format-specific checks.
It works independently when the umbrella is unavailable. Its `Doc` icon badge
identifies the plugin, not a watermark to add to user slides.

## Contract

- Use when: creating, revising, converting, or reviewing a PPTX deck or a
  scientific poster, particularly from papers, research data, or a template.
- Do not use when: only writing a paper, making a standalone scientific figure,
  or producing an HTML-only deck. Use the available writing, figure, or HTML
  specialist for those jobs.
- Owns: claim/source ledger, narrative and page briefs, design baseline,
  editable-object decisions, template-safe edits, notes, print settings, and
  final-file inspection evidence.
- Inputs: source/version, audience, purpose, duration or print dimensions,
  language, requested format, template, and required editability.
- Outputs: requested PPTX and/or print PDF, useful previews, source records,
  rebuild inputs where applicable, and a bounded verification report.
- Compose with: `scientific-presentation` for scientific communication and its
  rubric; `scientific-figures` for faithful schematics; `academic-writing` for
  manuscript interpretation; the available presentation tool for file mechanics.
  Do not assume another plugin or renderer is installed.
- Gates: every factual claim has a source locator; conclusions fit the evidence;
  editing scope is explicit; the final export is rendered and inspected before
  visual acceptance; unperformed checks are reported as unverified.

## Modes and reading

| Mode | Use when | Read | Result |
| :--- | :--- | :--- | :--- |
| `deck` | A new research or technical talk needs a clear argument | [Narrative](../../references/deck-narrative.md), [production](../../references/pptx-production.md) | Timed editable deck |
| `paper` | One or more papers become a literature report or reading-group talk | [Evidence](../../references/evidence-ledger.md), [narrative](../../references/deck-narrative.md) | Source-faithful talk with notes and backup evidence |
| `defense` | A thesis must demonstrate contribution and research quality | [Narrative](../../references/deck-narrative.md), [production](../../references/pptx-production.md) | Defense deck and targeted Q&A appendix |
| `template` | An existing deck must be revised or faithfully reused | [Production](../../references/pptx-production.md) | Native-template edits with stale-text and overflow checks |
| `poster` | Research must work at physical print size without narration | [Poster](../../references/poster.md) | Actual-size editable poster and print PDF |
| `review` | An existing file needs diagnosis, not an unsolicited rebuild | [QA gate](../../references/qa-gate.md) | Page/object-specific findings and authorized repairs |

Read [evidence-ledger.md](../../references/evidence-ledger.md) whenever claims,
figures, or numbers are sourced; read [qa-gate.md](../../references/qa-gate.md)
before delivery. [Source practices](../../references/source-practices.md) records
the eight upstream studies and which defaults were deliberately not imported.

## Workflow

1. Inspect the requested sources, current deck, and project instructions. Resolve
   source identity and version; extract audience, timing, language, canvas,
   template, and editing needs. Ask only about missing decisions that materially
   change the result. Do not invent presenter identity or institutional approval.
2. Discover available creation and rendering tools. Select one primary route
   from requested editability, template fidelity, math, and target application.
   Report missing capabilities; do not silently replace PPTX with slide images.
3. Inventory evidence and build the claim ledger before writing strong titles.
   Separate observed facts, interpretation, hypotheses, and teaching examples.
4. Build one storyboard with page takeaways, locked copy/data, visual anchors,
   source IDs, object handling, and acceptance conditions. Fix the title-only
   argument before polishing pages; derive page count from speaking time.
5. Record canvas, typography, semantic colors, grids, and figure rules in one
   design baseline. Re-read it and the page brief before building each page.
   Representative pages test a new style; approval is required only if requested.
6. Produce native text, tables, diagrams, and data charts where practical.
   Preserve evidence images; keep notes, source files, and numeric provenance.
   A style variant may change appearance, never scientific claims or values.
7. Export the final file, run structural checks, render every page, inspect the
   contact sheet and full-size pages, then repair and re-export affected content.
   Track structural, visual, target-application, and playback checks separately.
8. Deliver requested files, previews, provenance, editing limits, and remaining
   risks. Never describe package parsing as PowerPoint playback verification.

## Output contract

```text
Mode, audience, duration / print size:
Source version and claim-to-evidence sequence:
Production route and editable / preserved objects:
Final files, previews, and rebuild inputs:
Checks performed (tool, artifact, result):
Unverified checks, limitations, and unresolved source questions:
```
