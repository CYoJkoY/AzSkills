# Medical English Precision

Use when improving the English of a medical manuscript without changing the
science. The output is more precise, not grander.

## Preserve first

Before editing, identify the facts, the evidence level, the claim boundary, and
the section's purpose. An edit that changes any of them is out of scope.

Distinguish:

- language improvement versus meaning change
- precision versus style inflation
- clearer claim wording versus stronger claim wording
- journal-like tone versus artificially formal language
- editing versus scientific reinterpretation

If the input is too fragmentary to edit safely, ask for the surrounding
paragraph or section instead of guessing.

## Deterministic consistency checks

Run these before any stylistic judgment; they are mechanical, not taste:

1. **Abbreviations.** Used before defined, defined but unused, defined twice,
   or never defined. Define each once at first use.
2. **US/UK spelling.** Mixed variants such as analyze/analyse, tumor/tumour.
   Pick one against the journal's style and apply it everywhere.
3. **Numeric ranges.** Hyphen between numbers where an en-dash belongs
   (`5-10` should be written `5` + en-dash + `10`).
4. **p-values.** Mixed `P` and `p`; impossible `P = 0.000` (write `P < 0.001`).
5. **Hyphenation.** Variant forms of one term: follow-up, followup, follow up.
6. **Small numbers.** Single digits written as digits in running prose.
7. **Units.** Missing space between value and unit (`5mg` becomes `5 mg`).
8. **Thousands separators.** A float title using a period where the body uses
   a comma.

The author approves each category before it is applied, because some journals
mandate UK spelling or digits for all numbers. Re-run the checks after editing;
never claim a fix without the re-check.

## Sentence-level precision

Edit for:

- exact terminology (the standard name for the entity, not a near synonym)
- tense consistency per section
- article and preposition logic
- clause structure that removes ambiguity about what modifies what
- logical connectors that state the real relationship (because, whereas,
  therefore) rather than a vague "moreover"
- one name per concept across the whole manuscript

## Guard against over-strengthening

After editing, re-read for accidental escalation:

- more causal ("associated with" became "caused")
- more validated ("preliminary" disappeared, or "may" became "does")
- more clinical ("could inform" became "should be used")
- more definitive (a hedge removed where the data are uncertain)

If an edit changes any of these, revert it and explain why.

## Output shape

For major edits report: whether the input was sufficient, the editing scope,
the main problems found, the edited text, the reason for each major change,
the boundary the text still must not imply, and what extra context would
improve accuracy.

Numbers, p-values, effect sizes, units, citations, and claims are copied
verbatim. If a sentence's meaning is uncertain, leave it and ask rather than
inventing domain facts to smooth it.
