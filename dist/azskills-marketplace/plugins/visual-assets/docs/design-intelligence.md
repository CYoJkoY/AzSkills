# AzSkills Design Intelligence

This is a visual extension layer, not a Skill. [`SKILL-SYSTEM.md`](../skills/SKILL-SYSTEM.md)
owns the shared rules R01-R12 and precedence. This file adds only visual
judgment not already owned by a canonical Skill. The active Skill owns workflow,
quality gates, and output.

## Default visual direction

Define how color is used and what good design must achieve; do not prescribe
one palette or one visual style for every product. Explicit user direction,
the target project's authoritative identity and platform constraints take priority
over any example. With no stronger direction, start calm, restrained and refined:
soft, low-chroma surfaces with enough light and color to feel alive, clear text,
generous whitespace, deliberate spacing and one obvious focal point.

When the brief asks for gentleness, peacefulness or a relaxed feel, make that
calmness structural: stable layouts, comfortable reading measures, restrained
tonal separation and immediate, predictable actions. Arrange the next decision
beside its evidence. Let short gaps bind related controls and longer gaps mark a
change of subject. Prefer a clear surface and human details over simulated paper,
extra panels or oversized openings. Do not wash out text, hide controls or slow
down tasks to imply softness. The
[calm UI synthesis](../plugins/ui-design/references/calm-ui.md) compares Apple,
Material and Fluent principles with supplied style and layout references. It is a
scoped decision aid, not a universal palette, and does not establish suitability
for older users without user testing.

Seek the precision of Apple and the product simplicity of Linear as craft
references, without copying their identity. Elegance and a sense of lasting
substance come from proportion, typography and measured tonal depth. Avoid
plastic gloss, inflated controls, ornamental chrome and effects added only to
look expensive. Small natural corners, fine borders and soft, restrained shadows
support hierarchy. Every detail should help the task without calling attention
to its construction.

For an explicitly Apple-inspired UI, the
[UI refinement reference](../plugins/ui-design/references/apple-inspired-ui.md)
translates these principles into scoped decisions and an offline example. It
does not replace the repository identity or prescribe a skin for every product.

Build a product direction using the color relationships below. Wabi Press
(侘寂刊本) in [docs/DESIGN.md](DESIGN.md) is the AzSkills repository identity and
an available preset, not the automatic skin for other products. Its exact tokens,
theme API and compatibility mappings remain authoritative for its own examples.
Preserve each format's geometry: reading rhythm, tool density, fixed slide stages,
native Markdown and terminal-owned backgrounds.

### Product color relationships

| Role | Responsibility |
| :--- | :--- |
| Background and surfaces | Establish atmosphere and quiet separation between canvas, cards and overlays. |
| Main visual color | Express product identity in meaningful content or a focal region. |
| Action accent | Identify important actions and information, with legible hover, press and focus states. |
| Supporting colors | Separate secondary content, groups and data without competing with the primary task. |
| Semantic colors | Identify success, warning, error and information consistently, always with a label or symbol. |

These roles may share a hue, but identity, action and status remain independently
defined. A brand accent must not automatically mean error or success. Establish
the relationships and state variants together instead of choosing a single
"product color" and tinting everything with it.

| Product context | Possible expression, chosen from the brief |
| :--- | :--- |
| Technology | Focused fluorescent accents, gradients or dark backgrounds when they aid identity and legibility. |
| Business | Composed, restrained combinations with reliable status and action hierarchy. |
| Creative | Higher saturation and stronger contrasts concentrated around the work or signature idea. |
| Everyday life | Natural, soft, warm colors with clear, welcoming interactions. |
| Premium | A confident monochrome direction, subtle material cues and finely resolved light and shade. |

These are options, not category skins. Soft, low-saturation color is the quiet
starting point, not a ban on vivid color. Adjust by page, component, content and
scenario while preserving role meanings and a consistent visual language.
Gradients, transparency, layering and light/dark contrast are available when they
serve the product; validate text against the actual composited background.
Avoid muddy gray-on-gray, washed-out body text and arbitrary color changes.

### Anti-template defaults

Treat familiar AI-generated treatments as exceptions that need a stated job,
not as default polish. In particular, do not mark every quotation, note, or
callout with a saturated vertical bar or tinted box. Use quotation typography,
spacing, a clear label, or a quiet rule when those choices express the content
relationship. Reserve a bar for a real, repeated semantic distinction or an
established product pattern, and apply it consistently.

Also reject the automatic recipe of icon + short uppercase label + rounded card
for every section; three equal cards for unrelated ideas; pills for ordinary
metadata; one accent hue per section; and decoration added solely to fill open
space. Prefer the form implied by the content: prose stays prose, evidence stays
with its source, comparisons align by dimension, and status has both a semantic
label and a non-color cue. These are defaults, not bans on a deliberate,
evidence-based art direction or an explicit user request.

The quieter template deserves the same scrutiny: a uniform grid of white or gray
cards, one default blue accent, tinted icon squares repeated down every row,
tracked uppercase labels, gratuitous accent words, status dots without a status,
and whitespace that leaves the task below the fold. A match is a question, not a
finding. Verify that it harms the product's hierarchy or specificity before
changing it; real brand conventions and useful status patterns can stay when
their job is clear. Hide the logo and name as a quick specificity check, then
ask whether a close neighbor product would plausibly use the same composition.
Use the product's real content and tasks to guide any distinction; never invent
claims or add decoration to manufacture uniqueness.

Review truth alongside appearance: an empty state means a successful empty
response, failed requests remain errors, partial content is identified, and
visible labels and totals agree with their source. Task blockers, misleading
feedback and access failures outrank polish. Code heuristics and static scans
are leads to verify; a code-only review cannot claim a rendered or profiled
result.

Before adding a component or effect, record its job in the design rationale:
what relationship or action it communicates, how it improves first-read
comprehension, and which existing system rule it follows. If removal makes the
content clearer without losing function, remove it. Inspect the page once with
color and ornament reduced; its hierarchy and grouping must still read.

### Highlight without glare

Vivid color is allowed; raw stock saturation is not the goal. For fluorescent
green, electric blue, bright purple or orange-red, adjust hue, lightness and
chroma until the color reads refined and translucent rather than harsh. Prefer a
slightly quieter, deeper or lighter variant over the purest value a display can
show.

Spend highlight color on a small set of jobs: the key action, the current
selection, the important data point or focal area, a few decorative accents, and
one specific motion effect. Keep highlighted areas small and sparse. Avoid large
fields, many bright elements at once, and repeated accents that become noise.

Balance the palette. Pair saturated elements with quieter backgrounds and bright
elements with deeper layers. Neighboring colors should transition naturally
instead of competing for attention; decide which color leads on each surface and
let the rest support it.

Avoid pure-color clashes, strong glow, blooming neon halos and unnecessary
high-frequency flashing. Glow, gradient and translucency earn their place
through function or material meaning, not decoration.

The target feel is refined rather than showy, vivid rather than glaring, rich
rather than cluttered, individual yet ordered. Users should notice the design
first and the color second.

### Layout and alignment

Keep layouts simple and spacious, with one clear first action and progressive
disclosure for secondary detail. Use cards for meaningful groups, separated by
whitespace; reading, tables and dense tools keep their appropriate native forms.
Do not nest decorative boxes or distribute equal emphasis across every item.

Unless the user specifies a different text/background relationship, center
short UI labels horizontally and vertically within their containing control or
bounded status element. Center icon-and-label groups as one unit; reserve equal
space for asymmetric leading/trailing affordances. A user-specified layout takes
precedence. Long prose, editable values, navigation lists and numeric columns
use explicit reading/task alignment, recorded in the component contract; do not
apply page-wide text centering to them.

Separate sibling controls and content with real gap and padding. Prevent
unintended overlap, clipping and collisions at narrow widths, enlarged text and
translated labels. Text over imagery or another UI surface requires an explicit
relationship; intentional overlays must reserve space and preserve legibility.

### Interaction quality

Make the next step obvious and keep paths short. Every enabled action gives
immediate visible press or activation feedback on pointer, touch and keyboard,
followed by a clear result or named pending state. Hover alone is insufficient.
Use subtle micro-animation and smooth, interruptible transitions without bounce,
large zooms or continuous decoration. Reduced motion preserves static feedback;
disabled controls do not imitate an enabled press. Motion timing and mechanism
remain owned by the motion branch of `ui-design`.

### Foundational UI principles

Apply these standards across products while letting each product keep its own
identity, color direction, and page composition. Unify the logic of the system;
do not make every page look alike.

| Principle | Standard |
| :--- | :--- |
| Breathing room | Leave useful open space; separate functional regions; keep a clear focal point and vary layout rhythm with content. Use cards only when grouping helps. |
| Typography | Define display, heading, body, supporting, and control roles with a deliberate size and weight scale. Set readable line height, measure, tracking and paragraph gaps; check mixed CJK/Latin proportions and font fallback. |
| Detail restraint | Use a coherent radius family, natural shadows, light borders, one icon language, and aligned icon/text groups. Do not give every element a radius, shadow, gradient and border to make it feel premium. |
| Complete interaction | Specify the states each real component needs, including button hover/press/disabled/loading, field focus/error/success, menu open/closed/selected, and page loading/empty/error/ready. Feedback is immediate and proportionate. |
| Purposeful motion | Use smooth transitions for continuity, entry and state change. Avoid gratuitous rotation, bounce, scale, particles, or data motion that obscures the value. Respect reduced-motion preferences. |
| Coherent system | Reuse color roles, type, spacing/grid, geometry, elevation, icons, components, and interaction rules. Keep those relationships stable while allowing page-specific theme, palette and composition. |
| Responsive composition | Recompose content, navigation, density, targets, media and input behavior for each width and device. Do not shrink a desktop layout to simulate mobile support. |
| Accessible use | Check text contrast and size, non-color status cues, recognizable primary actions, keyboard behavior, visible focus, target size, and reduced motion. Beauty never weakens usability. |
| Lasting visual order | Choose elements for a clear purpose, control color weight, use varied layouts rather than card walls, size corners by component role, and build depth through tonal layers before shadow. Prefer stable craft over trends. |

Keep three tradeoffs explicit: do not sacrifice usability for appearance; do not
sacrifice product expression for uniform page styling; do not sacrifice visual
order for richness. A page should retain quality through layout, proportion,
type, details, and hierarchy even without vivid color, ornate decoration, or
complex animation. Aim for refinement, simplicity, breathing room, depth,
order, detail, flexibility, consistency, interaction, and comfort.

## Visual extensions

### Typography is structural

Define roles for display, heading, body, label, metadata, numeric data, and
controls. Verify font availability, fallback, glyph coverage, line height,
measure, and multilingual expansion. Do not shrink type to hide an overloaded
structure.

### Color is semantic

Give color explicit roles for canvas, surface, text, muted content, accent,
focus, selection, and status. Validate light and dark themes separately. Color
never carries critical meaning alone.

### Composition is not a component library

Use a focal point, a clear reading order, and a small set of recurring
structures. Prefer asymmetry, editorial splits, timelines, comparison matrices,
and annotated evidence when the content supports them. Do not assemble a page
from unrelated section templates.

### Motion is owned by `ui-design`

Motion purpose, mechanism, timing, review, audit, patterns, and SVG output
belong to the motion branch of [`ui-design`](../skills/modules/ui-motion.md). Visual composition may reserve a
motion role; it does not define duration, easing, or a second motion gate.

### Visual evidence

Apply R11 with visual checks: hierarchy in grayscale, real sizes, both themes,
density modes, long text, CJK and RTL, zoom, keyboard focus, and narrow width.
A result that only works in the author's viewport is unfinished.

## docs/DESIGN.md adaptation

docs/DESIGN.md is a visual input format, not a behavior contract. Use
[`design-system`](../skills/modules/design-system.md) for ingestion, normalization,
reconciliation, and provenance.

```text
Overview -> visual thesis
Colors -> semantic color roles
Typography -> type roles
Layout -> spacing and composition
Elevation -> surfaces
Shapes -> geometry
Components -> component and state matrix
Do's and Don'ts -> guardrails
Responsive -> executable QA
Agent Prompt Guide -> non-normative convenience
```

Evidence levels are `verified-token`, `verified-prose`, `inferred-usage`,
`implementation-choice`, and `unresolved`. Never present an inference as a
source fact.

## Visual owner map

The complete registry is [`skills.json`](../skills.json). This map names only the
owners that inherit this visual layer:

| Decision | Owner |
| :--- | :--- |
| docs/DESIGN.md source, tokens, semantics, provenance | `design-system` |
| Interface hierarchy, components, states, responsive behavior | `ui-design` |
| Interface motion construction, review, audit, SVG | `ui-design` (`motion*`, `svg`) |
| Named style preset, keyword trigger, preset token pack, loader primitive | `style-presets` |
| Identity, logo, character mark | `logo-generator` |
| Photograph-derived abstract editorial treatment | `photo-abstract-editorial` |
| Slide narrative, responsive HTML reports and composition | `frontend-slides` |
| Programmatic video and frame determinism | `remotion-production` |
| GitHub README | `document-writing` (`readme*`) |
| Steam Workshop page | `document-writing` (`steam-*`) |

## Inheritance

Visual Skills load this layer when they need visual judgment. Never copy these
paragraphs into another Skill. Do not apply this layer to backend, data,
infrastructure, or non-visual scripting work.
