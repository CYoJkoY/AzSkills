# Narrative and page planning

## Choose a spine, not a universal outline

An academic talk is not a compressed paper. Choose the one argument that fits
the audience and time. Situation-complication-resolution suits a research gap;
answer-first suits a decision briefing; a funnel suits specialist background.
Use the paper's reasoning rather than mechanically copying its section order.

For unfamiliar audiences, put the research question early (often page 2 or 3).
For methods, show the complete architecture once, then follow data flow with
focus crops: input, operation, output, and why each stage is needed. Introduce
evaluation conditions and metrics before interpreting scores.

Plan roughly no more than one substantial content page per speaking minute as
a starting budget, allowing slower equations and rapid visual sequences. Do
not impose a 20-page minimum or generate background solely to fill time.
Move secondary derivations, full tables, robustness tests, and likely questions
to an appendix. Multi-paper talks need a shared question and comparable evidence
conditions, not unsupported rankings across incompatible experiments.

Defense emphasis is question -> method -> evidence -> original contribution
-> limitations. Map judging or committee criteria to actual evidence. Keep
completed work separate from proposed work; prepare backup pages for the most
vulnerable assumptions, controls, and contribution boundaries.

## Single source of truth

For full decks use `design.md`, `storyboard.md`, `SOURCES.md`, `review/`, and
`outputs/` under the project directory, with build inputs and assets beside them.
Small edits reuse current records instead of creating a second project tree.
"Locked" means the current accepted baseline, not a ban on later user edits.
Accepted changes update that baseline and dependent pages before rebuilding.

A page brief can use this shape (values are illustrative, not research data):

```yaml
id: result-comparison
audience_takeaway: The observed effect holds only in the tested setting.
claim_ids: [claim-03]
locked_copy: [Takeaway title, metric and setting labels]
objects:
  - id: result-chart
    source_ids: [table-02]
    handling: native-rebuild
    visual_role: main evidence
acceptance:
  - Values and uncertainty match the source table.
  - Labels remain readable in the final PPTX render.
```

`preserve-source` retains original evidence images; `native-rebuild` uses
editable objects from exact source data; `concept-redesign` changes explanatory
form without pretending to be an observed result. Declare per-object choices.

## Page craft

- Use complete-sentence takeaway titles where the page supports a claim. Read
  titles alone as a ghost deck: they should express a coherent argument.
  Qualify titles when visible evidence is preliminary or confounded.
- Give each content page one primary visual anchor or exhibit. Supporting
  panels may form one coherent comparison, not an unrelated dashboard.
- For results, figure-left / interpretation-right is a useful starting layout,
  not a mandatory template. Annotations should show the "so what" on the data.
- Keep text subordinate to evidence. About 40 body words or 20-40% text area
  are warning heuristics, not reasons to remove necessary scientific context.
- Define every formula symbol at first use on that page in one consistent
  Notation box. Preserve exact symbols, units, subscripts, and domains. Hover
  aids and speaker notes cannot substitute for definitions in exported pages.
- Use a conclusion page for Q&A, with contact/source access if useful. Put
  references before it or in backup material; do not finish on a blank page.

## Speaker notes

For each page that needs explanation, write a short spoken script (often
30-60 seconds), the inference connecting evidence to title, a transition,
and a likely question with a source-bounded answer. Separate limitations that
must be visible from details safe to explain orally. Never hide a caveat in
notes when it changes the interpretation of a displayed result. Internal QA
logs belong in review records, not automatically in presenter notes.
