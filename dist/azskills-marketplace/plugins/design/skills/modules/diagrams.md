---
name: diagrams
description: Author, repair, and review technical diagrams as native vector artifacts, choosing the type from the relationships, budgeting complexity, routing orthogonal connectors, and verifying the rendered result instead of trusting a generator's exit code.
version: 1.0.0
status: module
family: interface
modes: [architecture, workflow, sequence, dataflow, lifecycle, erd, tree, class, timeline, waterfall, review, codebase]
---

# Diagrams

Turn a system, a process, or a repository into one readable diagram artifact.
This module owns type selection, semantic content, complexity budget,
connector geometry, label placement, editorial restraint, and rendered
verification. It does not own slide narrative, product interfaces, or
scientific figure fidelity.

Shared rules R01-R12 apply. Read [SKILL-SYSTEM.md](../SKILL-SYSTEM.md); visual extensions are in [design-intelligence.md](../../docs/design-intelligence.md).

## Contract

- Use when: a task needs an architecture, workflow, sequence, dataflow, lifecycle, ERD, tree, class, timeline, waterfall, or repository-overview diagram, or an existing diagram needs repair or review.
- Do not use when: the output is a slide deck (`frontend-slides`), a product interface (`ui-design`), a medical or biological mechanism figure (`scientific-figures`), or a logo (`logo-generator`).
- Owns: diagram type selection, node and edge semantics, complexity budget, orthogonal routing, label clearance, editorial hierarchy, and rendered verification.
- Inputs: the system or process to explain, the audience, source code or documents, any brand or design contract, target size, and the formats the viewer will use.
- Outputs: a native vector diagram and, when the local toolchain is used, its authored scene file, a rendered preview, and the gate receipt.
- Compose with: `design-system` when a DESIGN.md governs type and colour; `ui-design` when the figure is embedded in a product surface; `scientific-figures` when the subject is a medical or biological mechanism; `frontend-slides` when the figure ships inside a deck.
- Gates: the type matches the relationships, every node is one concept, the budget holds, connectors are orthogonal and labelled without overlap, no text is occluded, and the rendered artifact was inspected.

## Modes

| Mode | Use when | Workflow | Output |
| :--- | :--- | :--- | :--- |
| `architecture` | Components, services, or deployment boundaries | Inventory, group, place, route, verify | Architecture diagram |
| `workflow` | A process with decisions and branches | Actors, steps, branches, terminals, verify | Workflow diagram |
| `sequence` | Messages exchanged over time | Participants, ordering, returns, verify | Sequence diagram |
| `dataflow` | Where data is produced, transformed, stored | Sources, transforms, stores, sinks, verify | Dataflow diagram |
| `lifecycle` | States and the transitions between them | States, triggers, terminals, verify | Lifecycle diagram |
| `erd` | Entities, keys, and cardinality | Entities, attributes, relations, verify | Entity-relationship diagram |
| `tree` | One root with strict containment or hierarchy | Root, levels, ordering, verify | Tree diagram |
| `class` | Types, members, and inheritance or composition | Classes, members, relations, verify | Class diagram |
| `timeline` | Ordered events on a shared axis | Axis, events, grouping, verify | Timeline diagram |
| `waterfall` | Nested calls or stages with overlap | Stages, nesting, durations, verify | Waterfall diagram |
| `review` | An existing diagram needs an audit | Read, classify, rank, smallest fix | Ranked findings |
| `codebase` | A repository should become a diagram | Prepare evidence, select type, author, verify | Repository diagram |

## Workflow

### 1. Read the subject before choosing a shape

Collect what changes the diagram:

```text
Subject and one-sentence claim:
Audience and prior knowledge:
Relationships to show (containment, flow, order, state, type):
Nodes known and nodes inferred:
Evidence source (code, docs, interview, existing figure):
Target size and medium (page, slide, README, terminal):
Brand or DESIGN.md constraints:
```

### 2. Select the semantic pattern, then the visual type

Choose from the relationship the subject actually has, not from the look of a
familiar template. If the dominant relationship is containment, a tree or
architecture grouping carries it; if it is message order, a sequence; if it is
state change, a lifecycle; if it is transformation, a dataflow. State the type,
the intended size, and what the budget will force you to leave out before
drawing anything.

### 3. Budget the content

- One node is one concept. Split a node that needs a list inside it.
- Target a moderate density. Past nine nodes, prefer two diagrams over one
  crowded one.
- Keep at most two focal nodes and two callouts per diagram, and use the accent
  colour only for focal meaning, never as decoration.
- Every edge must carry information. Delete a connector when the layout already
  makes the relationship obvious.

### 4. Author the diagram

Write the complete candidate: nodes with stable semantic ids, edges with the
right direction and labels, grouping frames, and a title that states the claim.
When the local Archify toolchain is available, author its native JSON, read only
the schema and example for the chosen type, then run `finalize` once on the whole
candidate. A non-zero exit is never success; read the first failing gate, repair
that issue, and re-run the complete command.

### 5. Route connectors deliberately

- Orthogonal segments only, with consistent corner radius; a straight segment
  only when the endpoints share an axis.
- Labels sit in a real gap with an opaque mask behind them.
- Parallel lines keep a visible separation; fan-in and fan-out attachments
  spread along the node edge instead of sharing one point.
- A connector never crosses a node it does not connect, and a mask never
  covers a node drawn later.

### 6. Read it as the audience

Render at the real viewing size. Check hierarchy, label legibility, line
crossings, arrowheads, colour meaning, and CJK or long-word wrapping. Fix the
largest comprehension defect first; further polish only after the structure
reads cleanly.

### 7. Verify by evidence

Open the rendered artifact and inspect it. A passing validator never
establishes that the diagram communicates. Report the command, its exit code,
the gate receipt, and what you saw, and list anything you could not check.

## Editorial rules

The figure is an argument, not a decoration of the source. Apply these to every
mode:

- Prefer deletion over addition; the highest-quality move is usually removing a
  line, a label, or a box.
- Use one type scale with a clear title, node, and label relationship, and one
  restrained palette with an accent reserved for the focal idea.
- No glow, gradient, drop shadow, or floating legend inside the drawing area.
- Radius is a decision: either square or a small consistent radius, never a
  fashionable oversized one.
- Do not copy a Mermaid layout literally. Mermaid is a source for topology and
  meaning only; author the composition yourself.

## Native type reference

The ten drawable modes map to the local authoring types: architecture, workflow,
sequence, dataflow, lifecycle, erd, tree, class, timeline, and waterfall. A
`codebase` run is a separate investigation mode: gather directory, dependency,
and ownership evidence first, then choose one drawable type for the result.

## Quality gates

- [ ] The chosen type matches the dominant relationship in the subject.
- [ ] Every node is one concept and every edge carries information.
- [ ] The complexity budget holds, or the content was split into two diagrams.
- [ ] Connectors are orthogonal, non-overlapping, and never cross unrelated nodes.
- [ ] Every connector label has clearance and an opaque mask.
- [ ] At most two focal nodes and two callouts use the accent colour.
- [ ] Text is legible at the real viewing size, including CJK and long words.
- [ ] No glow, gradient, shadow, or floating legend is present.
- [ ] When the local toolchain ran, the final command exited zero and produced a passing receipt.
- [ ] The rendered artifact was opened and inspected, not merely generated.

## Output contract

```text
Claim the diagram makes:
Type and why:
Nodes and edges (semantic ids):
Budget decisions and omissions:
Connector and label checks:
Files written (scene, vector, preview):
Finalize or validation command and exit code:
Gate receipt:
Rendered inspection:
Unverified items:
```

For `review`, lead with ranked findings and the smallest corrective action per
finding. For a diagram-only request, keep the contract as working context and
return the artifact plus the short verification block.

## References

- [diagram-design.md](../../plugins/diagrams/references/diagram-design.md) - editorial diagram craft, complexity budget, anti-patterns, and connector geometry.
- [archify-native.md](../../plugins/diagrams/references/archify-native.md) - native authoring, finalize loop, receipt semantics, and repair discipline.
- [diagram-types.md](../../plugins/diagrams/references/diagram-types.md) - relationship-to-type selection for the ten drawable types.
- [codebase-diagrams.md](../../plugins/diagrams/references/codebase-diagrams.md) - evidence gathering and ownership mapping for repository diagrams.
- [Provenance](../../docs/THIRD_PARTY_NOTICES.md) - upstream repositories, pinned commits, and the independent implementation boundary.
