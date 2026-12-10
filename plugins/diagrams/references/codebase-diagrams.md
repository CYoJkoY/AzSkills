# Codebase Diagrams

This reference distils the repository-investigation mode of `tt-a1i/archify`.
It applies whenever the subject is a codebase rather than a described system.

## Gather evidence before drawing

Collect, from the actual repository and not from memory:

- Top-level directories and their declared purpose (manifests, READMEs,
  package files).
- Entry points: binaries, scripts, server routes, plugin manifests.
- Module boundaries and the imports that cross them.
- Ownership signals: CODEOWNERS, package scopes, plugin manifests, directory
  conventions.
- External dependencies and what they connect to.

## Choose the question first

| Question | Type |
| :--- | :--- |
| How is the system split into runnable pieces? | `architecture` |
| What depends on what? | `architecture` or `dataflow` |
| How does a request travel? | `sequence` or `dataflow` |
| Where does a workflow hand off? | `workflow` |
| What is inside this directory? | `tree` |
| How did the repository evolve? | `timeline` |

## Rules

- One diagram answers one question. A repository overview that tries to show
  structure, flow, and history at once answers none of them.
- Label inferred relationships as inferred. A clique in the imports is not a
  designed boundary.
- Aggregate before drawing: fourteen sibling packages of the same kind become
  one grouped node with a count, not fourteen boxes.
- Keep file paths out of node labels unless the path is the content. Prefer the
  concept the directory serves.
- State the commit or revision the evidence came from, and re-derive rather
  than reuse a stale map.
