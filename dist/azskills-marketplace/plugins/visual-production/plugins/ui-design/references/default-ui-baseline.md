# Default UI baseline

When a brief gives you a task but no visual direction, resolve one complete UI
from the task. The default is a way to make decisions, not a preset or a brand.
The [interactive preview](../preview/index.html) shows two different outcomes:
a field report queue and a reading guide.

Its current presentation applies [calm UI synthesis](calm-ui.md) to an
workspace and a quiet reading surface: a clear neutral canvas, jade selection,
pine-ink dark mode and small, subject-specific illustrations. Reuse the
reasoning when that direction is requested, not its sample palette or fictional
identity. The [Apple-inspired refinement](apple-inspired-ui.md) records the
preceding hierarchy work; the calm reference compares the later visual changes.

## Resolve what is already owned

1. Apply explicit user direction in its requested scope. A named preset is
   opt-in and must respect any standing project identity outside that scope.
2. Keep the target project's design contract, token API, native components,
   navigation, and working behavior. Map missing roles to that system before
   adding any values. On AzSkills surfaces, [Wabi Press](../../../docs/DESIGN.md)
   continues to own the identity.
3. For what remains undecided, derive a composition, density, type hierarchy,
   color roles, and states from the primary task. Choose the ordinary defaults
   yourself; ask only when a missing product fact would change the workflow or
   make the outcome unsafe or misleading. Record consequential assumptions.

Platform conventions and accessibility apply at every level. In a refinement,
repair the weakest part of the existing flow first; preserve stable choices
outside it. In a new surface, implement the full primary path before polishing
secondary screens.

## Choose the composition by task

Write one sentence: _The user needs to **do what**, with **what evidence**, under
**what constraint**?_ Give that answer the first visual and keyboard priority.

| Dominant task | Working composition | At narrow widths |
| :--- | :--- | :--- |
| Find, compare, or act repeatedly | Workbench: task heading and search/filter, aligned rows or a real table, contextual detail only when needed. Put one primary action beside the selected record. Use compact density for repetition. | Keep search and results first. Move detail into an explicit next view or inline disclosure if a long list would separate the record from its actions; preserve selection and return position. Scroll genuinely two-dimensional data within its region, not the page. |
| Complete a form or decision | Single task column: labels before fields, grouped inputs, guidance at the decision, one next or submit action, persistent entered values. | Keep the same reading and focus order. Stack related fields only as space requires; keep errors with inputs and actions clear of the keyboard. |
| Read, understand, or explore | Reading measure with a distinctive title and meaningful subject matter. Add a contents rail only when it saves navigation; place evidence, examples, and annotations where they are needed. | Keep the title and content above optional wayfinding. Convert the rail to local links or a disclosure without hiding essential content. |

For a mixed surface, choose one dominant composition per view and introduce a
secondary region only when it supports the active task. A public landing page
may use an expressive first screen; use the offer, evidence, and next action to
compose it, rather than leading with a stock hero or a wall of interchangeable cards.

## Start with a complete set of roles

Treat the values below as web starting points when the host has none. Tune them
to the actual content, locale, platform, and input method; do not translate web
geometry to native controls or terminal cells.

| Layer | Unowned starting point |
| :--- | :--- |
| Color | Build neutral canvas, surface, overlay, text, muted text, and outline first; then define identity, action/on-action, hover, press, focus, selection, and labeled status colors. Derive the identity hue from the content or use a neutral action if there is no evidence for one. Design both palettes when owning theme support; otherwise extend the host's supported themes. |
| Type | Start at 1rem body with 1.5–1.65 line height, 0.875rem supporting text, 1.25rem section headings and a page title around 1.75–2.5rem. Keep body reading measure near 60–70 characters, adjust for script and content, and use tabular numerals where values must align. Use system sans for tools; an editorial heading face is optional when it expresses the subject, not for every label. |
| Space and density | Start with 4/8/12/16/24/32/48px equivalents. Put related items closer than unrelated groups. Repeated rows can be compact without shrinking text or losing their action targets. Use at least 24×24 CSS px or equivalent spacing for targets; aim for 44×44 for touch actions. |
| Geometry and depth | Use a short radius scale (for example 0/4/8/12px) tied to containment; let rows, borders, and tonal separation do most of the grouping. Reserve raised layers for surfaces with actual stacking. Use one icon family, not emoji as controls. |
| Responsive layout | Start from source order and content widths. Add columns only where both regions fit meaningful content; let labels wrap, release fixed heights, and test at 320 CSS px and 200% text. Respect CJK/RTL requirements where applicable. |
| Access and motion | Check normal text at 4.5:1, large text at 3:1, necessary control boundaries and focus at 3:1 against adjacent colors. Prefer native controls and labeled focusable actions. Keep motion interruptible and optional; use the owner's motion guidance for timing and reduction. |

The preview colors are example implementation choices, not default product
tokens. Reuse role relationships and component behavior, not the sample hues.
Choose title scale by its job: a spacious overview or reading opener can use a
larger heading than a dense working panel. Do not inflate controls to match it.

## Complete the task, not just the resting screen

Use the host components and map the states that can actually occur:

| State | Visible behavior |
| :--- | :--- |
| Ready and selected | Keep the next action visible. Default to one even tint with heavier text or icon strokes, not a darker leading edge, inset strip or corner tab. Keep content aligned and keyboard focus independent. |
| Completion | Reserve the longest state label's space before an action changes to completed. Keep button height, padding and alignment unchanged; equal-role status filters use equal-width cells. Hidden sizing text must not enter the accessible name. |
| Hover, focus, press | Show an explicit focus indicator and immediate press feedback; do not require hover to discover an action. |
| Pending and disabled | Keep the action label or add a meaningful pending label, prevent duplicate requests, and keep the layout stable. Explain a restriction next to the control if it is not obvious. |
| Empty and no results | Distinguish a successful empty response from a filter miss. Offer the real next step, such as creating a record or clearing the query. |
| Error, offline, or partial | Say what failed or is incomplete, preserve input and useful existing content, and offer a truthful retry or recovery action. |
| Success | Confirm the result where it matters; make the updated record or next action visible without moving focus unnecessarily. |

For a work queue, align progress, search, filters and rows on one scan path.
Give evidence and the decision room beside that list, not below a banner. Keep the
chosen filter after an action, update list and detail together, and put undo
outside a panel that can disappear when the last record is handled. Distinguish
“all work completed” from “no filter matches”. On narrow screens, open a selected
record as a detail view with a visible return action; return focus to that record
without clearing the query or filter. If the focused action disappears, move focus
to the next detail or recovery action.

For a reading guide, pair the figure with its explanation. Stack them in reading
order when narrow; avoid a separate cover or a second frame around the page.
Preserve section URLs across reload and browser history,
open the correct view before positioning a target, and mark the current section
without relying on color, even when the entire guide fits without scrolling.
Release a sticky reference when space is tight.
Check the last heading in a short document: it may never reach the usual scroll
threshold even at the end of the page.

Before delivering, run the primary action in the rendered product with realistic
content and follow a failure or empty path back to a usable state. Check desktop
and narrow layout, keyboard tab order and focus, supported themes, long labels,
and reduced motion if motion is present. Fix task blockers, clipping, weak
contrast, and inconsistent roles before handoff. In a handoff-only task, specify
the same behavior and mark runtime checks as not run. Use references for a
specific unsolved problem; distinguish examined behavior from screenshots and
adapt the underlying principle instead of copying the example.
