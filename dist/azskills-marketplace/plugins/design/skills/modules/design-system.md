---
name: design-system
description: Consume, author, normalize, migrate, and audit DESIGN.md visual contracts with exact source evidence, semantic mapping, provenance, and executable QA. Use when a project has DESIGN.md, brand evidence must become rules, or an AzSkills surface needs contract validation.
version: 3.0.0
status: module
family: interface
modes: [ingest, author, migrate, audit]
---

# Design System

Convert design evidence into a contract that implementation Skills can execute.
This module owns source classification, token and semantic mapping, component and
state normalization, provenance, reconciliation, and design-contract QA. It does
not choose the frontend framework or produce the final interface.

Shared rules R01-R12 apply. Read [SKILL-SYSTEM.md](../SKILL-SYSTEM.md); visual extensions are in [design-intelligence.md](../../docs/design-intelligence.md).

## Contract

- Use when: a task consumes, authors, migrates, reconciles, or audits a DESIGN.md or another explicit visual contract.
- Do not use when: a project has no design source and only needs interface implementation (`ui-design`), or the task is runtime selection (`architecture`).
- Owns: source evidence, token normalization, semantic roles, component and state mapping, provenance, and design-contract verification.
- Inputs: DESIGN.md or source evidence, product context, existing tokens, target stack, themes, locales, accessibility baseline, and rendered surfaces.
- Outputs: normalized DESIGN.md contract, token map, component/state matrix, implementation notes, or audit findings.
- Compose with: `ui-design` to implement, `ui-design` for motion roles, `architecture` for stack boundaries, `frontend-slides` for fixed-stage mapping.
- Gates: no invented tokens; provenance is explicit; semantic roles and states are complete; representative output is rendered in every shipped theme.

## Modes

| Mode | Use when | Workflow | Output |
| :--- | :--- | :--- | :--- |
| `ingest` | An external DESIGN.md must become implementation rules | Classify, extract, normalize, map, verify | Normalized contract |
| `author` | A new DESIGN.md is needed | Inventory, token model, sections, examples, validation | New contract |
| `migrate` | An existing visual system must change | Preserve source, map, stage, verify, record | Migration plan and contract |
| `audit` | An existing contract needs review | Evidence, semantic coverage, state coverage, render | Ranked findings |

## Workflow

### 1. Classify the source

| Source class | Treatment |
| :--- | :--- |
| Token-bearing | Machine-readable values are exact; prose supplies intent and usage. |
| Prose-first | Explicit statements are `verified-prose`; do not fabricate a token database. |
| Mixed | Tokens supply values; prose supplies behavior, states, responsive rules, and rationale. |

Read the whole source before extracting. Preserve the original file unchanged as
evidence.

### 2. Extract primitives

Collect raw color, type, spacing, radius, border, elevation, and motion values.
Preserve source notation unless the target implementation requires a conversion.
Keep conversion formulas and rounding in the provenance record.

### 3. Map semantic roles

```text
canvas -> surface -> text -> muted -> accent -> focus -> selection -> status
```

- Map colors by observed role, not by names such as `primary`.
- Define background, main visual, action accent, supporting and semantic roles
  separately; choose their relationships from the product, not a universal hue.
- Map type into display, page title, section heading, body, label, metadata, numeric, and code roles.
- Map spacing into a reusable scale; keep one-off values local only when the source treats them as exceptions.
- Map motion into duration, easing, distance, and reduced-motion roles.

### 4. Map components and states

Use component -> variant -> state. Cover only real components, but include every
state the source or product supports: rest, hover, focus-visible, active, selected,
disabled, loading, empty, error, success, expanded, offline, and recovery.
Record label alignment, text/background relationships, gap and padding, and
immediate activation feedback. Center short control labels by default; document
user-directed or reading/task alignment and any intentional overlay explicitly.

### 5. Normalize into the AzSkills form

```text
Context -> Primitive -> Semantic -> Component -> State
          + Responsive + Accessibility + Motion + Provenance + Exceptions
```

The nine-section source vocabulary maps into this hierarchy; do not copy it into
every downstream Skill.

### 6. Record provenance

Classify every material decision:

| Level | Meaning |
| :--- | :--- |
| `verified-token` | Explicit machine-readable source value. |
| `verified-prose` | Explicit statement or table value in prose. |
| `inferred-usage` | Derived from repeated source usage. |
| `implementation-choice` | Selected for the target stack. |
| `unresolved` | Source is missing or ambiguous. |

Never present an inference as a source fact.

### 7. Reconcile multiple sources

Multiple DESIGN.md files are a reference corpus, not one averaged system.
Determine whether they describe one product or separate references; choose one
authority per visual domain; use secondary sources only for named gaps; record
precedence; re-run component and state mapping after reconciliation.

### 8. Contextualize before implementation

Inspect the target surface, existing system, stack, browser baseline, locales,
accessibility, performance limits, and existing icon and motion systems.
Classify each imported rule as adopt, adapt to platform, adapt to product, keep
as reference, or reject.

### 9. Verify the rendered contract

Render representative components at realistic sizes, in every shipped theme and
density. Check token consumption, hierarchy, state visibility, contrast, wrapping,
CJK and RTL, and narrow widths. Fix the mapping before polishing one component.

## AzSkills surfaces

Use the shared fallback and precedence in
[Design Intelligence](../../docs/design-intelligence.md#default-visual-direction).
The shared standard governs aesthetic quality; each target product defines its
own color relationships. Wabi Press remains the AzSkills repository identity
and an optional preset for other projects, with format-specific geometry:

| Surface | Adaptation | Root attribute |
| :--- | :--- | :--- |
| Reading documents and demos | Paper/ink, reading rhythm | None; editorial remains compatible |
| Dense tools | Same material via --wb-*; compact controls | data-surface="workbench" |
| AzSkills README art and slides | Repository identity, native format geometry | None required |
| Terminal or CLI | Semantic roles, terminal-owned background | None; ANSI at runtime |

The reference CSS palette applies at :root for its consumers. Preserve existing
paths, classes, theme API and aliases. Other products use their own semantic
tokens; do not copy the reference palette into them without a product reason.

New or changed AzSkills UI must pass the conformance gate in `DESIGN.md`: token-only
spacing, the icon grid, explicit state layering, a non-color selection cue, and no
horizontal overflow at 320 CSS px.

## Terminal target

The workbench contract includes a terminal render target defined in
[`DESIGN.md`](../../docs/DESIGN.md#terminal--tui-contract). The executable preview is
[`tui/preview.ts`](../../plugins/design-system/tui/preview.ts). It uses cell and row geometry, ANSI
semantic roles, ASCII fallbacks, and `NO_COLOR` plain mode. It is not a third
CSS layer or a separate palette; the workbench information architecture remains
the source of truth.

## Quality gates

- [ ] Source format is classified and the original evidence is preserved.
- [ ] Token and prose evidence are distinguished; unresolved values are labeled.
- [ ] Raw values map to semantic roles and component states.
- [ ] Product color relationships, alignment, non-overlap and activation feedback are explicit.
- [ ] Responsive, accessibility, and motion rules are executable.
- [ ] Existing product identity and stack are preserved.
- [ ] Multi-source conflicts have an explicit authority and precedence record.
- [ ] Representative output is rendered in each shipped theme and density.
- [ ] Contrast, focus, selection, and status cues survive without color alone.
- [ ] Terminal surfaces fit declared width classes and preserve plain-mode state cues.
- [ ] No complete third-party DESIGN.md or preview asset is copied.

## Output contract

```text
Source class and authority:
Visual thesis:
Primitive tokens:
Semantic roles:
Component and state matrix:
Responsive rules:
Accessibility and motion rules:
Implementation mapping:
Provenance and exceptions:
Verification evidence:
```

For implementation-only work, keep the contract as working context and return
only the decisions that change the artifact.

## References

- [design-system-guide.md](../../plugins/design-system/references/design-system-guide.md) - detailed extraction, section mapping, reconciliation, editorial conformance, and migration procedure.
- [design-md-adapter.md](../../plugins/design-system/references/design-md-adapter.md) - source-to-contract adapter.
- [design-md-schema.md](../../plugins/design-system/references/design-md-schema.md) - DESIGN.md schema reference.
- [source-format-matrix.md](../../plugins/design-system/references/source-format-matrix.md) - source class matrix.
- [stitch-design-md.md](../../plugins/design-system/references/stitch-design-md.md) - DESIGN.md authoring: source extraction, document structure, framework adaptation, and quality rules.
- [token-architecture.md](../../plugins/design-system/references/token-architecture.md) - primitive, semantic, and component token layers, naming, states, and audit.
- [`tui/preview.ts`](../../plugins/design-system/tui/preview.ts) - executable terminal preview and conformance gate.
