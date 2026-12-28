---
name: ui-design
description: Design, build, refine, review, and animate production interfaces with one visual thesis, a token-based system, complete states, responsive behavior, accessibility, purposeful motion, and rendered visual QA. Use for web apps, dashboards, tools, settings, forms, and component libraries.
version: 3.2.0
status: module
family: interface
modes: [build, refine, review, system, motion, motion-review, motion-audit, motion-pattern, svg]
---

# UI Design

Turn a product requirement into a coherent interface and a usable
implementation. This module owns the interface layer: hierarchy, composition,
components, states, responsive behavior, accessibility, and visual verification.
It does not choose the runtime, create identity marks, or publish repository and
storefront documents.

Shared rules R01-R12 apply. Read [SKILL-SYSTEM.md](../SKILL-SYSTEM.md); visual extensions are in [design-intelligence.md](../../docs/design-intelligence.md).

## Contract

- Use when: a task creates, changes, or reviews a product-facing interface, component system, or design token layer.
- Do not use when: the task is runtime selection (`architecture`), identity or character marks (`logo-generator`), or document publishing (`document-writing`).
- Owns: visual hierarchy, composition, component behavior, state coverage, responsive layout, accessibility, and rendered UI quality.
- Inputs: repository context, existing design system, normalized DESIGN.md when present, target users, primary tasks, locales, input methods, stack, and performance limits.
- Outputs: implemented interface, refined component, review findings, or design-system contract, with evidence from the rendered result.
- Compose with: `design-system` before implementation when a DESIGN.md exists; Motion is handled internally; `architecture` when the stack is unresolved.
- Gates: every relevant state is visible and distinguishable; keyboard, focus, contrast, and themes hold; the rendered result is inspected at real sizes.

## Modes

| Mode | Use when | Workflow | Output |
| :--- | :--- | :--- | :--- |
| `build` | New page, flow, shell, or component | Context, thesis, system, composition, implementation, QA | Implemented interface |
| `refine` | Existing UI needs hierarchy, polish, or coherence | Diagnose, rank, smallest visual change, verify | Focused diff |
| `review` | Read-only audit of an existing interface | Evidence, hierarchy, states, accessibility, verdict | Ranked findings |
| `system` | Implement a contract normalized by `design-system` in the target stack | Inventory, map, implement, document, verify | Token and component implementation |
| `motion` | Add or change interface motion | Purpose, mechanism, geometry, timing, interruption, accessibility, verify | Implemented motion |
| `motion-review` | Review an existing motion implementation | Context, motion gate, inspect, rank leverage | Read-only findings |
| `motion-audit` | Audit motion across a codebase | Inventory, frequency map, opportunity gates, plan | Read-only audit plan |
| `motion-pattern` | Adapt a distinctive interaction pattern | Static state, interaction contract, host-native translation | Pattern implementation |
| `svg` | Author or optimize animated SVG | Scope, mechanism, geometry, accessibility, performance, verify | Single-file SVG |

## Workflow

### 1. Read the product and the repository

Collect only what changes the design:

```text
Product and primary task:
Primary user and expertise:
Usage context and frequency:
Content density:
Locales and input methods:
Existing identity and tokens:
Framework and styling model:
Target devices and browser baseline:
Performance and accessibility constraints:
```

Inspect the app shell, routes, global styles, token files, component library,
theme handling, and existing design documentation. Preserve the existing system
unless the task explicitly replaces it.

For `build`, `refine`, and `system`, resolve the
[default UI baseline](../../plugins/ui-design/references/default-ui-baseline.md)
before styling. Fill only unowned decisions, within the diagnosed scope for
`refine`. Without direction, ship one task-led baseline, not a moodboard or a
request for the user to choose routine details.

When Apple-like refinement is requested, use the
[Apple-inspired decisions](../../plugins/ui-design/references/apple-inspired-ui.md):
content before chrome, grouped controls, coherent geometry and proportionate
type. Adapt those principles to the host, not Apple's branding or a blanket
glass effect. Judge visual elegance separately from successful task completion.

For gentle or relaxed briefs, use the [calm UI synthesis](../../plugins/ui-design/references/calm-ui.md).
Draw selectively from Apple, Material, Fluent and supplied references. Preserve
contrast, density and immediate feedback. Keep subject imagery outside text;
warmth needs no paper effect. Never infer elderly usability from appearance.

Follow task order. Align comparisons, put evidence beside decisions and use
proximity before containers. On narrow screens preserve sequence and a way
back. Check where the first useful item lands, not just whether the page fits.

For a comparative review, choose references for the same task and product
constraints. Test the current flow before editing: record a visible symptom,
its cost to the user, and a repeatable check. If scoring is requested, define
the criteria and weights first, then repeat the same checks after the change.
Separate observed behavior from documented patterns and untested assumptions.
Use the [worked comparison](../../plugins/ui-design/references/ui-benchmark.md)
as an example of the method, not a universal checklist or target score.

### 2. Lock one visual thesis

Write four lines before styling:

```text
Purpose: what the surface helps the user accomplish
Tone: what it should feel like
Constraint: what must not be compromised
Signature: the one or two ideas worth remembering
```

Choose one dominant direction from the product context using the
[shared aesthetic standards](../../docs/design-intelligence.md#default-visual-direction).
Start soft, calm and refined without becoming gray or lifeless; expressive
product color needs a purpose. Spend boldness on the signature ideas and keep
the rest quiet. Reject interchangeable shells, plastic gloss, decorative glass
or glow, card grids used as the whole composition, and emoji as an icon system.

### 3. Build from tokens and composition

Use this order:

```text
primitive -> semantic -> component -> state
```

Define color roles, type roles, spacing, geometry, borders, elevation, and motion
tokens before scattering raw values. Compose the page from task hierarchy,
reading order, grouping, alignment, density, and focal points. Cards and badges
are components, not a page architecture.

- Define background, main visual, action accent, supporting and semantic color
  relationships for this product; no shared example mandates its hue or font.
- Refine vivid hues instead of using raw stock values: tune hue, lightness and
  chroma, spend highlight color on the key action, selection, focal data and a
  few accents, and balance saturation against quiet surfaces. Avoid pure-color
  clashes, heavy glow and high-frequency flashing.
- Do not use saturated left bars or tinted boxes as the default treatment for
  quotes, notes, and callouts. Lead with type, spacing, a semantic label, or a
  quiet rule; use a stripe only for a real recurring distinction in the product.
- For a featured quotation without an established project style, use the
  [jade ripple](../../plugins/design-system/quote-ripple.svg) as a small opening
  mark, not a sidebar. Align the source with the text. Move the mark above the
  words on narrow screens. Keep routine citations and status notes unadorned.
- Reject the habitual icon + uppercase label + rounded card treatment for every
  section. Choose each structure from its content relationship and task.
- Establish readable type roles and a deliberate size/weight scale; check line
  height, measure, paragraph rhythm and mixed CJK/Latin proportions. Use
  generous whitespace, clear hierarchy and varied composition; cards group
  content only when useful.
- Keep radii, borders, shadows, icons and components coherent and role-based.
  Build depth through tonal layers before shadows; do not decorate every surface.
- Center short control labels and icon/label groups on both axes unless the
  user specifies another text/background relationship. Record reading/task
  alignment for prose, editable values, navigation and numeric data explicitly.
- Reserve room for icons, labels and feedback; use gap, padding and reflow to
  prevent unintended overlap at every width and text size.

### 4. Make the shell fit the work

Follow the shared fallback in [Design Intelligence](../../docs/design-intelligence.md#default-visual-direction).
For technical tools and dense workflows, adapt the product's own color roles to a workbench shell: compact
navigation, contextual sidebar, content-first main region, optional secondary
panel, and status feedback. Use a region only when it supports a real task.

- Offer compact and comfortable density when repetition or long lists justify it.
- Prioritize search or command entry, persistent selection, contextual actions, and keyboard navigation.
- Use system sans-serif for interface text and monospace for code, shortcuts, and technical values.
- For CLI or TUI surfaces, follow the [Terminal / TUI contract](../../docs/DESIGN.md#terminal--tui-contract): integer cell geometry, ANSI semantic roles, one-cell glyphs with ASCII fallbacks, and `NO_COLOR` parity. Do not translate pixel spacing, radius, shadows, or hover into terminal output.

### 5. Design the state matrix

Cover the states the surface actually has:

```text
default | hover | focus | active | selected
disabled | loading | empty | no-results | error | success
partial | offline | permission-denied | recovery
```

Selection uses a marker or shape plus emphasis. Focus remains visible after the
pointer leaves. Color never carries status alone. Destructive actions have a
distinct confirmation or recovery path.

Every enabled action needs immediate visible press/activation feedback for
pointer, touch and keyboard, then a result or pending state. Hover alone is not
feedback. Keep disabled states inert. Use subtle, smooth micro-transitions through
the motion branch; reduced motion retains visible static feedback.

### 6. Model responsive behavior

Define breakpoints from content pressure, not device names. Decide what moves,
collapses, stacks, scrolls, or hides at each width. Preserve primary content and
state across resize. Test long labels, CJK, RTL, 200 percent text, zoom, and
keyboard-only use.

### 7. Implement the smallest coherent system

- Reuse existing components before creating a variant.
- Keep domain state outside presentational components.
- Use semantic HTML before ARIA; use ARIA only to fill a real gap.
- Prefer CSS custom properties, native nesting, `:has()`, container queries, and logical properties when the baseline supports them.
- Animate only after the static states are correct; use the motion branch below and preserve the host token system.
- Keep icon geometry on one grid and one optical weight.
- Use real content or representative content; never invent metrics or proof.

### 8. Verify the rendered result

Run these passes in order: structure, states, responsive, accessibility, themes,
performance, visual QA. Inspect at realistic desktop and narrow widths, in light
and dark themes. Check a grayscale view: if hierarchy and grouping disappear
without color, the composition is not finished.

For reviews, rank findings by user impact and give one smallest corrective action
per finding. Separate observation, principle, recommendation, and tradeoff.
When refining a product, use the scoped diagnosis and staged workflow in
[implementation details](../../plugins/ui-design/references/implementation-details.md#24-anti-template-refinement-workflow).
Treat visual heuristics as leads to verify, preserve the task wiring, and do not
change navigation, business behavior, analytics, or product identity without
authorization. A logo-hidden specificity check can reveal generic composition;
it does not justify adding novelty without evidence from the product.

## Motion branch

For `motion`, `motion-review`, `motion-audit`, `motion-pattern`, and `svg`, load
the detailed workflow in [UI motion](ui-motion.md).
The merged branch retains the motion gates for purpose, frequency, smallest
mechanism, timing, interruption, reduced motion, input capability, performance,
and rendered verification. Review and audit modes remain read-only.

## Quality gates

- [ ] One visual thesis is visible in the result; decoration does not substitute for hierarchy.
- [ ] Product color roles express its identity; soft surfaces retain light and readable contrast.
- [ ] Highlight color is refined and sparse; no glare, neon bloom or high-frequency flashing.
- [ ] Quotes and callouts have no habitual accent stripe or tint; any such treatment has a named semantic role.
- [ ] Type hierarchy reads clearly; whitespace and layout rhythm support the task without card overuse.
- [ ] Radius, border, shadow, icon and component rules are coherent without blanket decoration.
- [ ] Short labels are centered within controls, or the user/task alignment is explicit.
- [ ] Controls, text and feedback do not overlap; whitespace separates meaningful groups.
- [ ] Enabled actions visibly respond to pointer, touch and keyboard activation.
- [ ] Each real component has the states its task requires; motion is purposeful, proportionate and reduced-motion aware.
- [ ] Responsive composition and accessibility preserve use across widths, input modes, contrast needs and keyboard focus.
- [ ] Product expression survives a shared system; usability and visual order are not traded for uniformity or richness.
- [ ] The first usable pass covers the primary task end to end; unknowns do not become fake actions, data, or unfinished visual defaults.
- [ ] Tokens exist for color, type, spacing, geometry, and state; raw values are not scattered.
- [ ] Every relevant state is present, distinguishable, and recoverable.
- [ ] Keyboard order, focus visibility, labels, semantics, and contrast pass.
- [ ] Long content, CJK, RTL, zoom, and 200 percent text do not break layout.
- [ ] Primary content survives every target width without horizontal overflow.
- [ ] Light and dark themes are both inspected; color is not the only status cue.
- [ ] Motion, when present, has a named purpose and reduced-motion parity.
- [ ] The rendered result is inspected at real sizes and content extremes.
- [ ] The implementation stays inside the existing stack and component system.
- [ ] The result contains no invented data, proof, screenshots, or links.
- [ ] The final response states what was verified and what remains unverified.

## Output contract

For implementation:

```text
Visual thesis:
System and token changes:
Components and states:
Responsive behavior:
Accessibility and theme checks:
Verification evidence:
Unverified items:
```

For review:

```text
Verdict:
Findings ranked by user impact:
Observation -> principle -> recommendation -> tradeoff:
Unverified items:
```

## References

- [Implementation details](../../plugins/ui-design/references/implementation-details.md) - detailed layout, typography, color, forms, motion handoff, performance, and review procedure.
- [Aesthetics](../../plugins/ui-design/references/aesthetics.md) - composition-first visual critique and anti-generic quality gate.
- [Craft details](../../plugins/ui-design/references/craft-details.md) - one-idea-per-screen, nested radii, exact spacing and motion values, real-browser gate, typography, color, surfaces, and icons.
- [Art direction](../../plugins/ui-design/references/art-direction.md) - dealing a committed direction, texture and depth with constraint, editorial rhythm, and the distinctiveness check.
- [UX overview](../../plugins/ui-design/references/ux/overview.md) - product-level UX analysis, platform patterns, and review workflow.
- [Motion workflow](ui-motion.md) - motion construction, review, audit, pattern, and SVG procedures.
