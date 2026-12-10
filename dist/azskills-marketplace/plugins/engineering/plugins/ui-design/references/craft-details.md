# Craft Details Reference

Load this reference for `ui-design` `build`, `refine`, and `review` modes when
the work needs exact values rather than direction. The canonical `ui-design`
contract owns scope, gates, and output. This reference supplies the concrete
detail layer only.

## One idea per screen

- Give each screen a single job and make that job the largest, earliest thing
  the eye finds. Secondary content supports it rather than competing.
- Cut anything that does not help the screen's job. A section that exists only
  to look full is filler; delete it or replace it with real content.
- State the screen's one idea in a sentence before laying it out. If the
  sentence needs "and", the screen is probably two screens.

## Radii and spacing follow containment

- Nested radius: an inner element's corner radius equals the outer radius minus
  the padding between them. A child flush inside a rounded parent gets
  `outer - padding`, never the same radius as the parent.
- Use a small radius set (for example 0, 4, 8, 12, full) and pick by element
  size and role, not by mood per component.
- Spacing comes from a scale (4 or 8 base). Prefer a few steps used
  consistently over many near-identical values.
- Group with space before reaching for borders or background fills. Proximity
  is the cheapest grouping signal and the first one to fix.

## Exact motion values

Use these as defaults, then adjust only with a reason:

| Interaction | Duration | Easing |
| --- | --- | --- |
| Hover / color change | 120-150 ms | ease-out |
| Press / tap feedback | 80-120 ms | ease-out |
| Enter (appear) | 180-240 ms | ease-out |
| Exit (dismiss) | 120-180 ms | ease-in |
| Expand / collapse | 200-300 ms | ease-in-out |
| Page / route change | 250-350 ms | ease-in-out |

- Movement that follows a user gesture (drag, scroll, cursor) is not timed; it
  tracks input directly and uses a spring only to settle.
- Springs: settle with `bounce: 0` unless overshoot carries meaning. Overshoot
  that does not express physics reads as a mistake.
- Animate transform and opacity. Avoid animating layout properties for motion
  the user sees every time.
- Respect reduced motion: replace movement with a short cross-fade, keep state
  change visible.

## Real-browser gate

- Open the actual result in a real browser before calling it done. A rendered
  page, not a mental model, is the evidence.
- Check the states that break layouts: empty, loading, long text, error, narrow
  width, zoomed text, keyboard focus.
- Compare against the brief at the real viewport the user will use; a desktop
  layout that only works at one width is unfinished.

## Typography and color discipline

- One type family unless the second earns its place; vary weight, size, and
  case before adding a second face.
- Keep line length readable (roughly 45-75 characters for body) and line height
  proportional to size.
- Build color from a small role set (text, muted text, surface, border, accent,
  danger) rather than a pile of one-off hex values.
- Check contrast on the real background, including over images and in both
  themes.

## Surfaces and icons

- Elevation is a hierarchy tool: few levels, each with a reason. A border and a
  shadow on the same element often cancel each other; pick one.
- Icons share stroke width, corner treatment, and optical size. Do not mix icon
  families in one interface.
- Icon-only controls need an accessible name and a comfortable hit area, not
  just a tooltip.
