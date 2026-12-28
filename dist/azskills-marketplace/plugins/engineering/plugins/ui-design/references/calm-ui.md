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
- Signature: a river landscape at the opening, then warm paper and jade-toned
  selection. The dark counterpart is pine ink, not inverted bright white.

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
| Editorial magazine | Warm paper, a serif opening and fine rules. | Sans-serif working labels; no tiny magazine captions. |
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

The result is one river-journal direction, not seventeen selectable skins. Keep
the working area visually regular. Nature is an introduction, not a substitute
for a task-specific composition or a requirement for unrelated products.

## Resolve the remaining weaknesses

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
study. Compare `a628e3c` and this change at the same 1280×900, 390×800 and 320×800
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

Accessibility and functional regressions are release gates, not tradeable score
points. Remaining limitations: this is two fictional views, the scenery adds
height to the opening, serif rendering varies by local fonts, and no real users
have tested the mood or long-session comfort. Review denser real content and
locales before applying the direction to a full product.

## Verification

- Run `node src/check-design-contract.ts`: text/status/action contrast in both
  palettes, input/focus boundaries, local assets and linked guidance.
- Visually inspect queue and guide at 1280, 768, 390 and 320 CSS px in light/dark.
  Check the phone opening does not place scenery behind its title.
- Exercise search/status filters, zero-result recovery, pending review and undo,
  narrow-screen return focus, theme switching, section links/reload/history,
  keyboard and 200% root text. The existing JavaScript behavior is unchanged.
- Under reduced motion, buttons have no transition and scenery remains static;
  forced colors retain explicit input, selected-control and focus boundaries.
- Keep current screenshots and actual test findings separate from this rubric.
  Static contrast tests cannot prove perceived softness or user satisfaction.
