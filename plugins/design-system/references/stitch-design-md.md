# DESIGN.md Authoring Reference

Load this reference for `design-system` `extract` and `document` modes when the
deliverable is a DESIGN.md. The canonical `design-system` contract owns scope,
gates, and output. This reference supplies the DESIGN.md authoring detail only.

## Read the source first

- Extract from the actual code or rendered page, not from what the product is
  described as. Sampling a handful of representative screens beats guessing.
- Identify the real tokens in use: colors as roles, type scale, spacing, radii,
  shadows, breakpoints. Note where values drift from the intended system.
- Record evidence per value (file, selector, or screenshot) so the document can
  be checked later.

## Document structure

Write DESIGN.md as a contract a new contributor or agent can follow:

1. Overview: what the product is and the feeling the interface should give.
2. Color: named roles with values, usage rules, and contrast notes.
3. Typography: families, scale, weights, line height, and when each level is
   used.
4. Layout and spacing: grid, spacing scale, radii, breakpoints.
5. Components: the core set with states and variants.
6. Motion: durations, easing, and what animates.
7. Do / do not: the rules that keep the system coherent.

## Frameworks adapt, rules do not

- Tailwind, CSS modules, styled systems, native: map the same roles into each
  stack. The framework changes the syntax, not the decisions.
- Prefer semantic names (surface, muted, accent) over literal ones (gray-100)
  in the document, even if the code uses literals; note the mapping.
- When the code and the document disagree, document the intended system and
  list the drift explicitly rather than codifying accidents.

## Quality

- Every token in the document should be findable in the product.
- No untested values: contrast and type sizes are measured, not assumed.
- Keep it scannable; a DESIGN.md nobody reads is not a design system.
