---
name: medical-manuscript-branch
description: Draft, audit, and revise medical research manuscripts as IMRAD prose, selecting the reporting guideline for the study type, bounding every claim by the evidence, and answering reviewers point by point. Use for clinical and biomedical papers, abstracts, and response letters.
version: 1.0.0
status: reference
family: publishing
modes: [write, audit, revise]
---

# Medical Manuscript Branch Reference

This is the medical manuscript branch of `document-writing` inside Writing. Use
it for `manuscript-write`, `manuscript-audit`, and `manuscript-revise` after
loading the [document contract](document-writing.md).

Deliver journal-ready prose that a reviewer could check line by line: every
number traceable, every claim inside the study design, every citation real.

Shared rules R01-R12 apply. Read [SKILL-SYSTEM.md](../SKILL-SYSTEM.md).

## Read before drafting

1. Establish the study type, research question, target journal, paper type,
   available data and tables, and existing draft. Ask only when a missing
   answer would change the draft; otherwise state the inferred design.
2. Select the reporting guideline from the study type with
   [reporting guidelines](../../plugins/writing/references/medical-manuscript/reporting-guidelines.md).
   The guideline drives the Methods subsections and the final coverage note.
3. Load the section guides in
   [IMRAD section guides](../../plugins/writing/references/medical-manuscript/imrad.md)
   for the sections you will write.
4. For revision work, load
   [peer review and response](../../plugins/writing/references/medical-manuscript/peer-review.md).
5. For language work, load
   [medical English precision](../../plugins/writing/references/medical-manuscript/english-precision.md).

## Write the manuscript

- Draft in IMRAD order: Methods, Results, Discussion, then Introduction and
  Abstract. Methods anchors the rest, and the framing sections depend on what
  was actually found.
- Lock an outline with section word budgets that fit the journal limit before
  writing prose. Plan tables and figures first so the narrative serves the
  data.
- Methods use the PICO order: design and ethics, participants, index test or
  intervention, comparator or reference standard, outcomes, sample size,
  statistical analysis, data availability.
- Results answer only "what did we find". Every sentence carries a number from
  a table or the analysis; no interpretation, no prior literature, no causal
  verbs for associations.
- Discussion follows the inverted funnel: key findings, comparison with anchor
  studies, clinical implications, limitations ordered by severity, then a
  conclusion bounded by the design.
- The Abstract is self-contained, matches the main text exactly, and leads
  with the pre-specified primary result rather than the largest effect.
- Write full paragraphs. Bullet lists belong only in structured abstracts that
  the journal requires.

## Audit the manuscript

For `manuscript-audit`, work read-only unless the user asks for fixes:

1. Detect the study type and the guideline it implies. Confirm when ambiguous.
2. Walk the checklist item by item and mark each PRESENT, PARTIAL, or MISSING
   with its section and location.
3. Separate items the author can fix by editing from items that need external
   facts (ethics approval, registration number, data access).
4. Check cross-section consistency: Methods statements against Results
   variables, abstract numbers against tables, claims against endpoints.
5. Rank findings by severity and return the coverage summary with proposed
   fixes for each gap.

## Revise the manuscript

For `manuscript-revise`:

1. Parse and number every comment (editor and each reviewer, with sub-items).
2. Classify each as MAJOR, MINOR, or REBUTTAL, then triage by intent: simple
   question, misunderstanding, further discussion, additional results, or
   statistical challenge. Confirm the classification before writing.
3. Flag comments that need new analysis or figures; hold their responses until
   the artifact exists.
4. Apply the changes to the manuscript first, then write the point-by-point
   response quoting the revised text and its location.
5. Never promise work that was not done, and never agree to a claim the data
   do not support. A bounded disagreement cites evidence and stays respectful.

## Verify and deliver

- Recompute percentages and re-read every number against its table. A direction
  reversal or a significance crossing is a blocking error.
- Resolve every citation. Use an explicit placeholder such as `[@NEW:topic]`
  for a reference not yet imported; never invent an author-year, DOI, or PMID.
- Match claim strength to evidence: association is not causation, a surrogate
  endpoint is not a care directive, and a cross-sectional design cannot license
  a prognostic claim.
- Run the final language pass on the exact final text, preserving facts,
  numbers, boundaries, and citations.

Deliver the manuscript or section, the guideline coverage note, the list of
items still needed from the authors, and any assumptions made. For an audit,
audit, return findings with anchors and no edits. For a revision, return the
revised text, the response letter, and the change summary.

Writing assistance is not study conduct. When the journal requires it, state AI
writing assistance separately from AI used in the research, with version,
access channel, date range, and responsible party.
