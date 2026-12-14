# Literature Positioning

Use for related work, novelty checks, concurrent-work checks, and any "has
anyone done X" question. The output is a defensible position, not a pile of
citations.

## 1. Frame the question

Write the search question and its facets before searching:

- population, dataset, or setting,
- intervention, method, or phenomenon,
- outcome or property,
- comparison or baseline,
- time window, given how fast the area moves.

Build a keyword matrix: one column per facet, with synonyms, spelling variants,
abbreviations, and field-specific terms. Record it in the sweep log.

## 2. Search several sources

Use the search tools available in the session, and query at least two
independent indexes when possible, for example a general web search, a
scholarly index, and a preprint server. Save every query verbatim. For each hit,
record title, authors, year, venue, identifier, source, and URL.

Use `since:` filters to keep a current sweep separate from the historical one.
A recent-work sweep is mandatory before submission, because a gap that was real
last year may be closed now.

## 3. Deduplicate

Match on DOI first, then on normalized title (lowercase, punctuation removed,
whitespace collapsed), then on author-year plus title similarity. Keep the most
complete record and note the sources that found it.

## 4. Screen and code relevance

Apply inclusion and exclusion criteria written before screening. Code each
candidate `include`, `maybe`, or `exclude`, with a one-line reason. Title and
abstract screening comes first; full-text reading second.

Do not let a citation from the user's draft skip screening. It may be wrong,
retracted, or irrelevant.

## 5. Snowball from seeds

Take the strongest included works as seeds, then:

- **backward**: read their references,
- **forward**: find works that cite them,
- **author and venue**: check the same groups and venues for follow-ups.

Stop when a round adds fewer than about one new relevant work in five. Record
the per-round counts, because the saturation number is evidence that the search
was adequate.

## 6. Extract at read time

Fill one row per included paper while reading, not later from memory:

| Field | Content |
| :--- | :--- |
| Citation | Full, verifiable record |
| Question | What it asks |
| Data or setting | Sample, domain, constraints |
| Method | What it actually does |
| Result | Main finding with the reported number |
| Limitation | What it cannot show |
| Relation | Supports, contradicts, extends, or is orthogonal |
| Use in this paper | Background, method, comparison, or gap evidence |

## 7. Synthesize by theme

Group papers by the idea they contribute, not by publication year or author.
For each theme, state what the group collectively established, where it
disagrees, and what it left open. A related-work section is an argument about
the shape of a field, not an annotated bibliography.

## 8. Write the positioning paragraph

Move from broad to narrow:

1. the field's established result, with representative citations,
2. the tension or limitation that remains,
3. the closest prior attempts and why each falls short,
4. the specific gap this paper takes,
5. one sentence on how it takes it.

Attribute ideas to the paper that actually introduced them. Do not stack ten
citations on one sentence to look thorough; group them only when they support
the same claim.

## 9. Gap-coverage check

For every plank of the gap:

- name the nearest prior work,
- state the exact property it lacks,
- confirm that property from the source, not from the abstract alone,
- mark `covered`, `partly covered`, or `open`.

If a plank is `covered`, change the contribution rather than hiding the overlap.
An honest smaller claim survives review; an inflated one does not.

## 10. Concurrent work

Before submission, re-run the recent sweep and check preprints. If concurrent work
overlaps, state it plainly, explain what remains distinct or what changed, and
never imply priority you cannot support.

## 11. Deliverable

Return:

- the search question and keyword matrix,
- queries run, sources, dates, and hit counts,
- the deduplicated candidate list with screening codes,
- the extraction table for included papers,
- snowball rounds with saturation counts,
- the positioning paragraph,
- the gap-coverage table,
- and a short list of what the search could not cover.
