# Reference and Number Integrity

Use before submission, after any revision, and whenever a claim depends on a
citation or a repeated number.

## Reference verification

For each entry compare the claimed record with a real one from a library record,
DOI resolver, publisher page, or preprint page:

| Field | Check |
| :--- | :--- |
| Title | Match after normalizing case and punctuation |
| Authors | Same first author and order; note truncated author lists |
| Year | Publication year, not online-first year, unless the venue uses that |
| Venue | Journal, conference, workshop, or book, not a preprint that was later published |
| Identifier | DOI, PMID, arXiv id, or ISBN resolves to the same work |
| Version | Retraction, erratum, or major revision status |

Classify:

- `VERIFIED`: all load-bearing fields agree.
- `MISMATCH`: a record exists but a field differs. Show claimed and actual.
- `NOT-FOUND`: no record found. Hand-verify with another source before saying
  it is fabricated; small venues, workshop papers, theses, books, and older
  works are poorly indexed.
- `RETRACTED` or `CONCERN`: the source exists but is retracted or carries an
  expression of concern. The citation must be removed or the claim rewritten.

Never "fix" a reference by inventing a nearby plausible record. Ask the author
which work was intended when two records are plausible.

## Claim-citation fit

For each citation-bearing sentence, read the cited source's abstract and the
relevant passage, then mark:

- `supports`: the source shows the specific claim.
- `partly`: the source shows something narrower or in another population.
- `does not support`: the source is adjacent but does not show it.
- `contradicts`: the source shows the opposite.

A reference that is real but attached to the wrong claim is as damaging as a
fabricated one.

## Number audit

List every number that appears more than once, with all its locations:

- N at each stage: screened, eligible, included, analyzed, excluded and why,
- group sizes and their sum,
- percentages and the fraction they come from,
- means, medians, SD or IQR, effect sizes, confidence intervals, P values,
- degrees of freedom and model terms,
- table and figure labels against the prose,
- supplement against main text.

Rules:

1. Recompute percentages, totals, and simple derived values.
2. Keep rounding consistent; do not show 0.1 in one place and 0.10 in another
   without a reason.
3. A P value near the threshold, a reversed direction, or an interval that
   crosses zero where the text says it does not is a blocking error.
4. Distinguish "not significant" from "no effect".
5. When the data files exist, check the claimed numbers programmatically and
   show the script output.

## Cross-section consistency

Compare title, abstract, methods, results, discussion, conclusion, tables,
figures, and supplement:

- Is the endpoint worded the same way everywhere?
- Is the analyzed population the same?
- Does the abstract report the prespecified primary outcome first?
- Do the conclusion's verbs exceed the results?
- Are prespecified and exploratory analyses labeled consistently?
- Do figure and table numbers cited in the text exist and say what the text says?

Separate true contradictions from acceptable section-specific summary
differences.

## Deliverable

Return a verdict table with one row per item, the locations involved, the
severity, and the exact resolution. End with a count: verified, mismatched,
not-found, retracted, and unresolved. Do not declare integrity complete while
any item is unresolved.

