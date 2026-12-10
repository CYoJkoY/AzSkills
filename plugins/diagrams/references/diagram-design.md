# Editorial Diagram Craft

This reference distils the public methodology of `cathrynlavery/diagram-design`
(MIT, pinned in `docs/THIRD_PARTY_NOTICES.md`) into AzSkills rules. The upstream
skill text, prompts, and examples are not vendored; only transferable principles
are restated here.

## The figure is an argument

A diagram exists to make one claim legible. Name the claim in one sentence before
drawing. If the claim needs two sentences, it is usually two diagrams.

Prefer deletion over addition. The highest-quality move is usually removing a
line, a label, or a box that repeats what the layout already says.

## Complexity budget

| Element | Working maximum |
| :--- | :--- |
| Nodes | 9 |
| Arrows | 12 |
| Accent (focal) nodes | 2 |
| Callouts | 2 |
| Motion steps, when animated | 8 |

Past nine nodes or twelve arrows, split into two diagrams rather than shrinking
type or crowding space. Target a moderate density: a diagram that needs a legend
to be read is over budget.

## One concept per node

A node holds one idea and a short noun phrase. A node that needs a bulleted list
inside it is a group pretending to be a node: promote its items to their own
nodes, or move the detail to surrounding prose.

## Accent is editorial, not a flag

Use the accent colour to mark the one or two things the viewer should look at
first. It is a reading aid, not a status badge. Everything else stays in the
neutral scale. Never use accent to distinguish categories; use shape, grouping,
or label text for that.

## Connector geometry

These rules separate a professional figure from a generator dump:

1. **Orthogonal only.** Segments run horizontally or vertically, with a
   consistent small corner radius. A straight segment is allowed only when the
   two endpoints share the same x or y.
2. **Labelled gaps.** An arrow label sits in a real 6-10 px gap between the line
   and the label's neighbours, over an opaque mask.
3. **No overlap.** Parallel connectors keep at least 12 px between them.
4. **Fan attachments spread.** When several connectors meet one node edge,
   their attach points are spaced `L * k / (N + 1)` along that edge, with at
   least 12 px between neighbours.
5. **No crossing through nodes.** A connector may not pass through a node that
   is not its endpoint.
6. **Masks stay behind.** A label mask may never cover a node drawn after it.

## Anti-patterns

Reject all of these:

- Dark canvas with cyan or purple glow as the default "tech" look.
- A monospace font used as the universal diagram face.
- Every node the same box style, so hierarchy is invisible.
- A floating legend inside the drawing area instead of labels on the figure.
- Arrow labels without masks, so the line runs through the text.
- Vertical text on arrows.
- Three equal-width summary cards standing in for a diagram.
- Drop shadows of any kind.
- Oversized pill radii; use a small consistent radius or none.
- Accent colour spread across half the figure.
- Disclosure content hidden by default.
- Reproducing a Mermaid layout literally instead of authoring the composition.

## Working grid

Lay out on a 4 px structural grid. Decide the semantic pattern first, then the
visual type. Before drawing, say in one line what the diagram is, its size, and
what the budget forced out.

## Rendered verification

Inspect the export at the size the audience will see. Check reading order,
label legibility, crossing count, arrow direction, and colour meaning. A clean
validator run is necessary, not sufficient.
