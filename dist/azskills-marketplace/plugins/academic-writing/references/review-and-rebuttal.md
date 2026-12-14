# Review and Rebuttal

Use for pre-submission critique, simulated peer review, and responses to
reviewers.

## Review: three passes

Work read-only unless the user asks for fixes. Cite locations by section and
paragraph or line.

### Pass 1: claims

Extract every claim in the abstract, introduction, results, discussion, and
conclusion. For each, note the evidence offered and judge it `supported`,
`overstated`, `unsupported`, or `contradicted`. Flag claim inflation between
abstract and body, and conclusion verbs stronger than the design allows.

### Pass 2: methods and numbers

- Does the design answer the question that was asked?
- Is the analysis population defined and consistent?
- Are assumptions checked or at least acknowledged?
- Is uncertainty reported for every estimate?
- Do the numbers agree across text, tables, figures, and supplement?
- Are the prespecified and exploratory analyses distinguished?

### Pass 3: adversary

Write the strongest honest rejection case, as a skeptical expert in the field
would. Then judge which parts the paper survives and which it does not. This is
more useful than a list of small objections.

## Review findings

Each finding contains:

- a stable id and severity: `fatal`, `major`, or `minor`,
- location,
- what was observed,
- why it matters,
- the smallest sufficient fix,
- what only the author can confirm.

End with a triaged fix plan ordered by how much each fix changes the decision.

## Simulated-review honesty

A simulated review is decision support, not a real peer review. State the
version reviewed, the material actually available, the model and run, and its
limits. If you review from several perspectives in one model, label it
`single-model multi-lens review`; a new chat does not make the lenses
independent.

## Rebuttal: parse before answering

Number every comment, including sub-items. Classify each atomic point:

| Type | Response strategy |
| :--- | :--- |
| Misunderstanding | Quote the text that already addresses it, then make it clearer. |
| Valid and fixable | Thank briefly, make the edit, quote the new text with its location. |
| Valid but not fixable now | Acknowledge the limit honestly, explain what was done instead. |
| Disagreement | State the evidence politely, concede what is true in the comment. |
| Out of scope | Explain why it does not affect the claim, or defer it explicitly. |

Then rank the points by how much they drive the decision, and budget the
response accordingly. A long letter that answers trivia while dodging the main
objection fails.

## Rebuttal: write

1. Open with a short summary of the main changes, not a restatement of praise.
2. Answer each point in its own block: reviewer label, the comment in short
   paraphrase, the answer, the evidence, and the change.
3. Answer in the first sentence. Then support.
4. Quote the revised text and point to its location.
5. Include new analyses only if they were actually run, with the output.
6. Keep a respectful, plain tone. Do not flatter, and do not argue about tone.

## Consistency guard

Before sending, map every promise in the letter to an edit in the manuscript, and
every edit back to the comment it answers. Remove promises with no edit, and
edits with no explanation. The revised manuscript and the letter must agree
exactly.

## Deliverable

For a review: ranked findings and a fix plan. For a rebuttal: the response
letter, the change map, and a list of points still needing author input or new
analysis.

