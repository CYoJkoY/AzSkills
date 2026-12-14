---
name: academic-writing
description: Draft, position, verify, review, and revise academic papers and theses across disciplines. Use for paper outlines and section drafts, related-work positioning and novelty checks, reference verification, statistics and results write-up, reviewer-style critique, rebuttals, response letters, and prose polishing.
---

# Academic Writing

Produce and defend publication-grade academic work. Improve the layers in this
order: the argument, the literature position, the evidence, then the prose. A
weak paper rarely fails on sentences; it fails because the claim is missing, the
gap is not real, or the results are reported in a shape the field does not trust.
Do not polish prose on top of a missing argument.

This plugin is a standalone specialist attached to the Writing plugin.
`document-writing` keeps journal-facing IMRAD structure and reporting-guideline
coverage for medical manuscripts; this skill owns cross-discipline argument,
literature positioning, reference integrity, results reporting, review, and
rebuttal. When both apply, use Writing for the manuscript contract and this
skill for the evidence and citation work.

## Non-negotiables

These hold in every mode and override shortcuts:

1. Never invent a citation, statistic, sample size, quote, DOI, PMID, or
   author-year pair. Anything remembered but unverified stays
   `[@VERIFY: short description]` until it is checked against a real record.
2. Numbers are traceable. Every statistic comes from the author's data, a
   supplied table, or a verified source. Placeholders look like `[N=__]` and
   `[mean=__]`, never like plausible results.
3. One term per concept. Reuse the manuscript's established names for
   constructs, groups, variables, and systems, including in tables and figures.
4. Hedging is calibrated, not decorative. Match verb strength to evidence
   strength and hedge once, not with stacked modals.
5. This is a writing-quality tool, not an authorship-laundering tool. The
   author owns the claims, verifies every citation, and follows the venue's and
   institution's AI-disclosure policy.
6. Preserve what the user established: research question, design, endpoints,
   ethics facts, author list, and confirmed numbers. Do not resolve real
   conflicts by silently rewriting one side; list them for the author.

## Choose a mode

| Mode | Use when | Read | Produce |
| :--- | :--- | :--- | :--- |
| `draft` | Outline, write, or restructure a paper, chapter, or section | `references/argument-structure.md`, then others as reached | Draft text with an outline and open-item list |
| `position` | Related work, novelty check, "has anyone done X", concurrent work | `references/literature-positioning.md` | Search log, extraction table, positioning paragraph, gap check |
| `verify` | Reference list, number audit, or cross-section consistency | `references/reference-integrity.md` | Verdict table and resolved or flagged items |
| `review` | Pre-submission check or reviewer-style critique | `references/review-and-rebuttal.md` | Ranked findings with location, why it matters, and a fix |
| `rebuttal` | Reviews arrived; response letter or revision plan | `references/review-and-rebuttal.md` | Point-by-point response and change map |
| `report` | Results section, statistics, tables, figures, scale scores | `references/results-reporting.md` | Reported results with effect sizes and uncertainty |
| `polish` | Tighten academic prose without changing content | `references/prose-quality.md` | Edited text plus a change summary |

A full paper runs `draft`, which includes `position`, `report` when
empirical, `verify`, and `polish`. Whatever the entry point, check the layer
above it first: related work cannot be fixed without the contribution claim, and
a rebuttal cannot be written without re-reading what the paper actually claims.

## Draft

1. **Scope.** Establish venue and format, length budget, contribution type,
   and stage (blank page, outline, draft, revision). Infer from supplied files
   and context; ask only what is genuinely missing, in one message.
2. **Argument.** Read `references/argument-structure.md`. State the
   contribution first ("We show X by doing Y, which matters because Z"), name
   the gap type, and lock a section skeleton with one-line jobs. Agree on the
   paragraph-level introduction outline before full prose.
3. **Position.** Run the `position` workflow. The gap claim must survive the
   gap-coverage check before the introduction is drafted.
4. **Draft in evidence order.** Methods and Results first for empirical work,
   then Discussion, Introduction, Related Work, and Abstract and Title last.
   One point per paragraph, topic sentence first, and a skim test on every pass.
5. **Polish.** Run `polish` on the full draft.
6. **Gate.** Run the quality gate below and report failures instead of
   silently shipping them.

## Position

Follow `references/literature-positioning.md`: define the keyword matrix and
inclusion criteria, search several sources, deduplicate by DOI and then
normalized title, code relevance, snowball backward and forward from seeds until
new relevant work drops below roughly one in five, fill an extraction table at
read time, synthesize themes, write the positioning paragraph, and check that
every plank of the gap names its nearest misses. Re-run the currency sweep just
before submission.

Use the available search or browser tools for the search. Keep a sweep log with
the query, source, date, counts, and what was excluded and why, so the author can
reproduce it. Show real table rows and saturation counts, not just a summary.

## Verify

Follow `references/reference-integrity.md`. For each reference, classify it:

- `VERIFIED`: record found and title, authors, venue, year, and identifier agree.
- `MISMATCH`: record found but a named field differs; state both values.
- `NOT-FOUND`: hand-verify before calling it fabricated; small venues,
  workshop papers, books, and pre-digital work are thin in indexes.

Also audit numbers that repeat across abstract, body, tables, figures, and
supplement: sample sizes, percentages, effect sizes, degrees of freedom, group
counts, and directions. A crossing of significance or a reversed direction is a
blocking error.

## Review

Follow `references/review-and-rebuttal.md`. Work read-only unless asked to fix.
Run three passes:

1. **Claims.** Extract each claim and check it against its evidence.
2. **Methods and numbers.** Check design validity, statistical shape, and every
   reported number.
3. **Adversary.** Write the strongest honest rejection case, then judge whether
   the paper survives it.

Rank findings `fatal`, `major`, or `minor`, each with a location, the problem,
why it matters, and a concrete fix. Do not soften an internal review; the point
is to find the sinking review before submission does.

## Rebuttal

Parse reviews into atomic typed points: misunderstanding, valid-and-fixable,
valid-but-unfixable-now, disagreement, or out-of-scope. Identify the one to three
score-driving points and spend words there. Decide the revision plan before
writing the letter, answer in the first sentence, and lead with evidence rather
than rhetoric. Every promise in the letter maps to an actual edit; never agree to
a claim the data do not support, and never promise work that was not done.

## Report

Follow `references/results-reporting.md`. Give each test its full reporting
shape with effect size and uncertainty, score scales exactly as validated,
model repeated measures as repeated measures, and keep interpretation out of
Results. When data files are available, verify claimed numbers programmatically
and show the check.

## Polish

Follow `references/prose-quality.md`: remove significance inflation, vague
attribution, filler, boilerplate transitions, and decorative hedging while
keeping calibrated hedging, exact terminology, and formal register. End by
asking what still reads as assembled boilerplate rather than an author's
argument, answer it, and fix it.

## Quality gate

Before presenting a final draft, check and report each item:

- The contribution appears with identical scope in the abstract, end of the
  introduction, and conclusion, with no inflation between sections.
- Every reference is `VERIFIED` or hand-verified; no `MISMATCH` or `[@VERIFY]`
  remains; each citation supports the specific claim it is attached to.
- Numbers agree everywhere they repeat, and degrees of freedom agree with N.
- Every acronym is defined at first use, and terminology is stable across text,
  tables, and figures.
- Limitations are concrete to this study, not generic future-work filler.
- Length is within the venue budget, and anonymization is correct for the
  review model.
- Claims stay inside the design: association is not causation, a surrogate is
  not a care directive, and cross-sectional data cannot license prognosis.

## Output

Deliver full papers and sections as files; keep short fragments inline.
Reviews, response letters, and revision plans are files. When revising an
existing text, describe the moves you changed and why, not a line-by-line diff,
unless a diff was requested.

When AI writing assistance must be disclosed, describe it separately from AI
used in the research, with the tool, version, date range, and responsible party.
