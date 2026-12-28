# Apple-inspired refinement

Use this direction when the user asks for Apple-like clarity or the host already
uses native-style controls. It is not a new default brand or an instruction to
make every product look like macOS. Existing identity and platform contracts
still win outside the requested scope.

## Learn the principle, not the skin

Apple's [Get to know the new design system](https://developer.apple.com/videos/play/wwdc2025/356/)
describes content and controls as distinct layers, coherent shapes, and typography
that clarifies structure. [Build a UIKit app with the new design](https://developer.apple.com/videos/play/wwdc2025/323/)
explains shared containers for related glass controls. These are native system
guidelines, not a requirement to recreate the material in CSS.

For the [offline preview](../preview/index.html), adapt grouping, proportion,
type hierarchy and content priority. Use opaque surfaces: there is no moving
content behind these controls that would justify blur. Keep the local river
diagram rather than borrowing Apple imagery, logos or proprietary fonts.

## Diagnose and resolve

The earlier [benchmark](ui-benchmark.md) measures review and reading tasks. Its
90/100 result does not establish aesthetic excellence. This pass addresses
the remaining visual weaknesses without changing that historical score.

The subsequent [calm UI synthesis](calm-ui.md) adapts this workspace for an
explicitly gentle brief and records its own visual rubric. Its warm-paper and
jade presentation is a local art direction, not an Apple color recommendation.

| Visible weakness | Cost | Refinement |
| --- | --- | --- |
| Separate navigation and repeated outlined buttons competed with the content. | Scanning the chrome took attention from the selected report. | Put view switching in the header. Group mutually exclusive choices, use a tonal selected segment, and reserve the solid action color for the review decision. |
| List and detail read as neighboring pieces rather than one workspace. | The relationship between selection and decision was weak. | Use one outer surface, a quiet sidebar and a fine divider. Retain the selection mark and text status; do not turn each row into another raised card. |
| Similar-sized headings and repeated metadata flattened the hierarchy. | The page did not establish a clear entry point. | Use a strong page title, a smaller list heading and a distinct report title. Give observations a readable measure and group metadata near its report. |
| The guide's heading, diagram and body lacked a shared editorial rhythm. | The page felt like a component sample, not a considered reading experience. | Use a generous title-and-diagram opening, then a quieter contents column and readable body. Preserve the original field subject and restrained earth/water colors in the diagram. |

## Reusable decisions

- Identify the primary content and one primary action before adding surfaces.
  Larger type and whitespace should create hierarchy, not just enlarge chrome.
- Group controls that share a purpose. A segmented treatment suits two or three
  short, mutually exclusive choices; let long or localized labels wrap safely
  instead of compressing text or forcing equal widths at every breakpoint.
- Use one small radius family with sensible nesting: the workspace contains
  rows, and a segmented container contains its selected segment. Separate
  decoration from the high-contrast boundaries needed for input and focus.
- Use tonal separation before shadows. A subtle outer elevation can distinguish
  a workspace from its canvas; rows and content sections do not need their own
  floating layers. Never stack faux glass or blur every container.
- Treat light and dark as separate palettes. Keep secondary text legible,
  maintain labeled status colors and selection marks, and preserve meaningful
  diagram labels. Do not lower contrast to imitate a screenshot.
- Use the platform's system font stack, not an unlicensed font download. Keep
  the product's subject and identity recognizable instead of importing Apple's.

## Verification and limits

The preview uses only local HTML, CSS, JavaScript and inline SVG. No remote
font, image, library or service is needed when opening the file directly.
The redesign preserves filtering, selection, review/undo, narrow-screen return,
section URLs and the theme toggle. Native controls remain keyboard-operable;
focus outlines, reduced-motion and forced-color treatments remain explicit.

Run `node src/check-design-contract.ts` to verify both palettes and the local
asset contract. Visually inspect desktop and 390px/320px widths in both themes,
then exercise review/undo, a zero-result search and recovery, section navigation,
reload and keyboard focus. Record actual findings separately from static tests.
This is an interpretation of Apple's public principles, not Apple certification
or a user-tested claim of improved satisfaction.
