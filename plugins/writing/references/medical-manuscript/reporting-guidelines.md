# Reporting Guideline Selection

Use when choosing or auditing a reporting guideline for a medical manuscript.
The guideline drives the Methods subsections and the coverage note delivered
with the draft. Name the checklist, the version, and the extension.

## Primary guideline by study type

| Study type | Primary guideline | AI extension |
| :--- | :--- | :--- |
| Randomized controlled trial | CONSORT | CONSORT-AI |
| Observational cohort, case-control, cross-sectional | STROBE | -- |
| Routinely collected data (registry, claims, EHR) | RECORD (with STROBE) | -- |
| Mendelian randomization | STROBE-MR (with STROBE) | -- |
| Diagnostic accuracy | STARD | STARD-AI |
| Prediction model | TRIPOD+AI | TRIPOD-LLM for language models |
| Systematic review / meta-analysis | PRISMA 2020 | PRISMA 2020 for Abstracts |
| Diagnostic test systematic review | PRISMA-DTA | -- |
| Scoping review | PRISMA-ScR | -- |
| Meta-analysis of observational studies | MOOSE (with PRISMA) | -- |
| Case report | CARE | -- |
| Qualitative study (interviews, focus groups) | COREQ | -- |
| Qualitative study (general) | SRQR | -- |
| Survey / questionnaire | CROSS (CHERRIES for internet) | -- |
| Health economic evaluation | CHEERS 2022 | -- |
| Animal study | ARRIVE 2.0 | -- |
| Quality improvement | SQUIRE 2.0 | -- |
| Tumor-marker or prognostic biomarker | REMARK | -- |
| Causal question on observational data | TARGET (with STROBE, RECORD) | -- |
| Burden-of-disease estimate | GATHER | -- |

## Risk-of-bias tools

| Appraisal | Tool |
| :--- | :--- |
| RCTs | RoB 2 |
| Non-randomized intervention studies | ROBINS-I |
| Non-randomized exposure studies | ROBINS-E |
| Diagnostic accuracy studies | QUADAS-3 (QUADAS-2 only to reproduce an older review) |
| Prediction models | PROBAST (PROBAST+AI with AI methods) |
| Systematic reviews | ROBIS, AMSTAR 2 |
| Missing evidence in meta-analysis | ROB-ME |
| Observational studies | NOS (or design-specific tools) |

## How to run the audit

1. Detect the study type from the manuscript, not the author's wish. If two
   types plausibly apply, ask which one the journal will treat as primary.
2. Select the primary instrument and the extension. A systematic review of
   diagnostic accuracy uses PRISMA-DTA, not PRISMA 2020 alone.
3. Score each item PRESENT, PARTIAL, or MISSING, with the section and line or
   heading where it is addressed.
4. Note items that belong in another section or artifact (flow diagram in
   Results, checklist as a supplement) so they are not double-counted as
   missing.
5. Split gaps into author-fixable text edits and items that need external
   facts (registration number, IRB approval, data access statement). Never
   invent an external fact.
6. Report coverage as addressed over applicable items, list the gaps by
   severity, and give a concrete fix for each text gap.

## Abstract checklists

Many journals run a separate abstract checklist (for example PRISMA 2020 for
Abstracts). Score it on its own denominator against the abstract alone; it is
not a subset of the main checklist.

## Licensing note

Official checklists carry their own licenses, several of them non-commercial.
Quote item text only as the license allows; otherwise summarize each item in
your own words and cite the official source for the author to download.
