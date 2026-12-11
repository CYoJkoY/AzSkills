# IMRAD Section Guides

Section-level guidance for `manuscript-write`. Draft in the order shown by the
[medical manuscript branch](../../../../skills/modules/medical-manuscript.md):
Methods, Results, Discussion, then Introduction and Abstract.

## Methods

Purpose: let another researcher reproduce the study from this section alone.
Write in PICO order, in past tense, as full paragraphs.

1. **Study design and ethics.** Design label, single or multicenter,
   retrospective or prospective; approving body, approval number, consent
   status (obtained or waived) taken from the approval document; Declaration of
   Helsinki or other statement only where the journal asks; the reporting
   guideline declaration.
2. **Participants.** Study period with start and end dates, operational
   inclusion criteria, exclusion criteria with a clinical reason each, how
   participants were identified, and an explicit time-zero definition. A gap
   between eligibility assessment and follow-up start is a source of immortal
   time bias; describe how it was handled.
3. **Intervention or index test.** Protocol, equipment and settings, reader
   characteristics and experience, blinding, how cut-offs were chosen, how
   disagreement was resolved, and software with version.
4. **Comparator or reference standard.** What was used and why, whether it
   was applied to everyone, whether its assessors were blinded, and the
   interval between index test and reference standard.
5. **Outcomes.** Primary and secondary endpoints with measurement instrument
   and timing, defined before the tests that analyse them.
6. **Sample size.** Power, alpha, expected effect, attrition allowance, or the
   justification for a data-driven design.
7. **Statistical analysis.** Analysis population, primary model, assumption
   checks, effect sizes with confidence intervals, multiplicity control,
   missing-data strategy, and software with version.
8. **Data management and availability.** Recording, anonymization, access,
   and repository.

Never invent ethics numbers, randomization methods, or reagent details. Write
`[AUTHOR TO SPECIFY: ...]` instead.

## Results

Purpose: report what was found, nothing more. Every sentence carries a number
that appears in a table, figure, or the analysis output.

Order: study population (flow, exclusions, baseline table), primary outcome
one paragraph each, secondary outcomes, subgroup and sensitivity analyses.

Self-check each sentence:

- No "why", no prior literature, no interpretation.
- Causal verbs only when the design supports them; associations use "was
  associated with".
- No interpretive hedges ("suggests", "implies", "as expected").
- No evaluative adjective without the number behind it.
- Percentages recomputed, not copied by eye; exact p-values except p < 0.001.

An "incremental value" claim needs the nested comparison: baseline predictors
against the augmented model, with a paired delta in C-index or AUC, NRI, IDI,
or decision-curve net benefit. Without that comparator, claim standalone
performance only.

## Discussion

Purpose: explain why the results matter, bounded by the evidence.

Structure:

1. **Summary.** Two or three sentences restating the main findings with the
   primary metric, ending on why they matter.
2. **Comparison with prior work.** One theme per paragraph: state the prior
   finding with citation, whether this study agrees, and if not, how methods or
   population explain the difference. Do not list studies mechanically.
3. **Clinical implications.** What changes for practice or future research,
   inside what the design can support.
4. **Limitations.** Each one: what it is, how it was mitigated, and which way
   the residual bias could move the result. Do not open with "this study has
   several limitations".
5. **Conclusion.** The single most important finding and its implication, as a
   citable statement. Do not end with "further studies are needed".

Keep the conclusion verb inside the design's reach. A cross-sectional or
single-visit study cannot claim prognosis or a screening interval; a surrogate
endpoint cannot direct care.

## Introduction

Three or four paragraphs: the clinical context and burden, the specific
knowledge gap, and the objective stated precisely with the hypothesis. For
model studies, say which workflow step changes if the model works.

## Title and Abstract

Title: study design and population plus the main finding, no question-only
titles, no overclaiming adjective.

Abstract: follow the journal's structured format exactly (Background,
Methods, Results, Conclusions, or Key Points). Every number matches the main
text and tables. Lead with the pre-specified primary result, not the largest
secondary effect. The final sentence is a clinical implication.

## Language and tense

- Methods and Results: past tense.
- Introduction and Discussion: present tense for established facts, past for
  this study.
- Abstract: matches the section it summarizes.
- Prefer active voice; passive only when the agent is irrelevant.

## AI-assisted writing

When the journal requires disclosure, separate AI used to write from AI used
in the conduct of the study. A writing-assistance statement itself needs the
version, access channel, date range, and responsible party, with no
placeholders left.
