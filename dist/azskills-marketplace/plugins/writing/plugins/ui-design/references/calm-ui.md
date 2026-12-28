# Calm UI synthesis

Use this direction when the brief asks for a gentle, peaceful, warm or relaxed
interface. The goal is clarity without aggression, not faint controls or slow
tasks. Existing product identity, platform conventions and accessibility still
win. The [offline preview](../preview/index.html) is a fictional field desk,
not an AzSkills business application or a universal skin.

## One direction, several sources

Translate the requested feeling into four decisions before styling:

- Purpose: review field reports with evidence, or read a short river guide.
- Tone: warm, composed and unhurried; no dashboard urgency or decorative noise.
- Constraint: keep legible text, immediate actions, all existing state and
  navigation behavior, light/dark themes and offline use.
- Signature: small field drawings, jade selection and an open neutral canvas.
  The dark counterpart is pine ink, not inverted bright white.

The following are official principles, not evidence of market ratings or user
preference for this implementation. This synthesis does not copy vendor assets,
proprietary fonts or component libraries.

| Reference | Supported principle | Local adaptation | Do not import |
| --- | --- | --- | --- |
| [Apple HIG: Layout](https://developer.apple.com/design/human-interface-guidelines/layout.md) and [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility.md) | Order by importance; group through alignment, space or containers. Convey meaning beyond color and respect reduced motion. | One workspace, a clear reading order, coherent radii and a selected-row mark. Keep opacity on working surfaces. | Liquid Glass everywhere, Apple branding or pale text that only resembles a screenshot. |
| [Material 3: Usability](https://m3.material.io/foundations/usability/overview) and [Transitions](https://m3.material.io/styles/motion/transitions/applying-transitions) | Hierarchy uses size, placement, spacing and containment; motion is selective and accommodates reduced animation. | Use tonal grouping for short filters and one filled primary action; keep geometry stable during updates. | A card for every paragraph, a rainbow of accents, bouncing selections or delayed completion. |
| [Fluent 2: Color](https://fluent2.microsoft.design/color/) and [Motion](https://fluent2.microsoft.design/motion/) | Neutral roles establish hierarchy; semantic colors communicate status, not decoration. Motion is functional, short and non-jarring. | Independently define canvas, surface, action and status roles; pair amber/jade status with text. | Acrylic as a default, indiscriminate success-green decoration or motion required to understand a change. |

Jade is our scoped art direction, not a color mandated by these systems. “Relaxed”
describes the requested mood; it does not establish usability for older people.
Actual older-user requirements need their own content, target-size, vision,
cognition and task testing. Keep errors conspicuous and truthful when present.

## Select from the supplied references

The user supplied seventeen style notes. They are inspirational descriptions,
not externally verified products or mandatory presets. Borrow the relationship
that serves this task, not all of each style's rules at once.

| Supplied style | Useful relationship | Limit in this workbench |
| --- | --- | --- |
| Apple | Space, proportion, restrained emphasis. | No proprietary assets or decorative glass. |
| macOS frosted glass | Layer discipline and a quiet dark surface. | Opaque pine-ink layers; no blur behind task text. |
| Notion | Content-first reading and unobtrusive chrome. | Keep visible controls and selected-section marks. |
| Editorial magazine | Proportion, quiet margins and fine rules. | Keep system type; skip the paper frame and oversized cover. |
| Zen garden | Composed emptiness and a few focal elements. | No animated ripples or space that pushes actions away. |
| Natural organic | Earth/plant tones and subject-led identity. | Natural shapes stay in the header, not input boundaries. |
| Soft UI | Low-chroma color and gentle corners. | Restrained shadow; no hovering or inflated controls. |
| Watercolor | Layered soft edges in a picture. | Tonal SVG landscape only; no texture behind text. |
| Victorian botanical | A recognizable specimen and quiet annotation. | Local bridge/water/marker drawings, not antique ornament. |
| Cyanotype | A subject-led image separated from a readable index. | No full-blue working canvas or imported specimens. |
| Quantized line field | Structured repetition and intentional gaps. | No dense line pattern behind a list or body copy. |
| Neumorphism | Consistent lighting direction. | Do not rely on shadows to identify an input or button. |
| Pencil sketch | A humane, illustrative subject. | Keep crisp geometry and typography for actual controls. |
| Surrealism | Slow visual atmosphere. | No tilted text, warped time or forced slow interactions. |
| Art Nouveau | Plant-led flow. | No ornate frames, fully curved controls or long transitions. |
| Cottagecore | Warmth and everyday natural imagery. | No stitched borders or decorative clutter. |
| Dark academia | A quiet, enveloping dark reading surface. | No leather texture, gold-on-brown chrome or dim body text. |

The result is one field desk, not seventeen selectable skins. Keep
the working area visually regular. Nature is an introduction, not a substitute
for a task-specific composition or a requirement for unrelated products.

## Choose a layout by the work

Start with what people need to see together. Use the fourteen layout studies as
alternatives, not a checklist of effects. The same two columns can support a
decision or explain an image; neither needs a printed sheet behind it.

| Layout studies | Useful relationship | Decision for this example |
| --- | --- | --- |
| F-pattern, dashboard | Keep repeated checks on a stable edge. | Align count, search, filters and rows. No separate metrics strip. |
| Fixed sidebar, holy grail | Keep context available alongside changing content. | Pair list and detail; skip a third rail. On phones return to the selected row. |
| Bento, magazine grid | Allocate space by importance. | Give the report or prose more width than the index or figure, without boxing every item. |
| Z-pattern, horizontal gallery | Connect a small number of visual stops. | Pair the diagram with its explanation; never require sideways discovery to read a label. |
| Masonry, stacked cards | Browse irregular images or reveal one item at a time. | Neither suits comparing similar reports. Keep titles and statuses in a single ordered list. |
| Vertical timeline, scrollytelling | Preserve sequence when it carries meaning. | Read waterline before debris line. Both remain directly reachable without a staged reveal. |
| Parallax scrolling, parallax magazine | Separate foreground from scenery. | Use scale and still tones only. Omit the decorative landscape on phones, not the explanatory diagram. |

## Review of the earlier palette change

The preceding Apple-inspired version already fixed grouping and review flow.
The remaining issue was emotional tone rather than missing functionality.

| Visible weakness at revision `a628e3c` | Consequence | Change |
| --- | --- | --- |
| Cool gray, system blue and bold sans-serif headings dominated both views. | Clear but formal; limited warmth for the requested relaxed feeling. | Warm paper neutrals, jade action/selection and moderate serif headings; keep working text sans-serif. |
| The opening had a title but little connection to the field subject. | It felt like a generic component demonstration. | A local, static SVG river landscape, restricted to the opening and separate from report text. |
| The sidebar's gray fill made list/detail feel tonally distinct. | Stronger partition than the brief required. | One paper surface and a fine structural divider; use jade fill only for selected rows and grouped filters. |
| Uniform text-only rows lacked subject cues. | Similar records took more reading to distinguish. | Consistent small bridge, water and marker drawings; retain complete titles and text statuses. |
| Bright charcoal/blue dark mode repeated the technical tone. | Day/night appearances did not share the same warm character. | A separately checked pine-ink palette with light sage text and independently defined action/status roles. |

## Visual review rubric

This is an internal design judgment, not an objective measurement or a user
study. Compare `a628e3c` and `5d30e6e` at the same 1280×900, 390×800 and 320×800
viewports, both themes, default local fonts. Each criterion is rated 0–5:
0 fails, 1 major conflict, 2 inconsistent, 3 competent, 4 coherent, 5 exemplary;
half points indicate a judgment between adjacent anchors.
Weighted points = rating / 5 × weight. Use the same anchors before and after;
do not confuse the historical [functional score](ui-benchmark.md) with taste.

| Criterion | Weight | Before | After | Reason |
| --- | ---: | ---: | ---: | --- |
| Hierarchy and proportion | 25 | 4 | 4 | Existing workspace remains clear; the landscape does not displace task content. |
| Warmth and tonal harmony | 25 | 3 | 4.5 | Paper, jade and pine ink meet the brief more closely than cool blue/gray. |
| Reading rhythm and typography | 20 | 4 | 4.5 | A serif opening and quieter titles contrast with readable working labels. |
| Restraint and consistency | 15 | 4 | 4 | Few surface levels and no animated scenery; the header remains a deliberate decorative choice. |
| Subject identity | 15 | 2 | 4.5 | River scenery and aligned subject drawings give both views a common character. |
| **Total** | **100** | **69** | **86** | A better fit to this brief, not perfection or market consensus. |

## Layout review against `5d30e6e`

The landscape, repeated queue heading and padded sheet delayed the first report.
The guide separated the diagram from the prose with a cover and a second index.
Keep the subject cues but remove that detour: one heading, aligned controls, a
single tonal detail surface, and section links attached to the figure.

| Same visual rubric | Weight | Before | Now | Reason |
| --- | ---: | ---: | ---: | --- |
| Hierarchy and proportion | 25 | 4 | 4.5 | The list and the decision start together; the diagram and text share an edge. |
| Warmth and tonal harmony | 25 | 4.5 | 4.5 | Jade, pine and small drawings carry warmth without cream paper. |
| Reading rhythm and typography | 20 | 4.5 | 4.5 | System headings shorten the opening without tightening prose. |
| Restraint and consistency | 15 | 4 | 4.5 | Both views use the same canvas, gutters and column proportions. |
| Subject identity | 15 | 4.5 | 4.5 | The river diagram and report drawings remain at every size. |
| **Total** | **100** | **86** | **90** | Internal judgment, not a measured gain in task speed. |

In offline Edge at default text size, these are the top edges in CSS pixels from
the viewport top on initial display, before → after. At 390×800 the first guide
section now starts within the viewport rather than below it.

| Viewport | Search | First report | First section heading |
| --- | ---: | ---: | ---: |
| 1280×900 | 346 → 221 | 512 → 367 | 582 → 220 |
| 768×800 | 338 → 205 | 504 → 351 | 535 → 208 |
| 390×800 | 354 → 233 | 520 → 379 | 845 → 552 |
| 320×800 | 372 → 233 | 538 → 379 | 838 → 518 |

These positions describe this sample, not fixed offsets for a product. Local
fonts, longer translations and denser queues can change the fit. Accessibility
and task completion are gates, not tradeable points. No user study establishes
long-session comfort.

## Verification

- Run `node src/check-design-contract.ts`: text/status/action contrast in both
  palettes, input/focus boundaries, local assets and linked guidance.
- Visually inspect queue and guide at 1280, 768, 390 and 320 CSS px in light/dark.
  Check the phone opening retains the first record and the guide's explanation.
- Exercise search/status filters, zero-result recovery, pending review and undo,
  narrow-screen return focus, theme switching, section links/reload/history,
  keyboard and 200% root text. Follow both section links on a no-scroll viewport.
- Under reduced motion, buttons have no transition and scenery remains static;
  forced colors retain explicit input, selected-control and focus boundaries.
- Keep current screenshots and actual test findings separate from this rubric.
  Static contrast tests cannot prove perceived softness or user satisfaction.
