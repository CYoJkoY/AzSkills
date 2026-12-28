# UI benchmark: reviewing reports and reading a field guide

The [offline preview](../preview/index.html) scored **65/100 before and
90/100 after** on the task checks below. The biggest gaps were finding unfinished
work, reversing a decision, and reopening a shared section. The existing type
hierarchy, distinct palettes and labeled controls were worth keeping.

This assessment covers the two working examples in Design 7.18.0 and 7.19.0.
It measures observable behavior and visual hierarchy, not user satisfaction,
market rank or the quality of every interface produced with the module.

The current preview also has a later
[Apple-inspired visual refinement](apple-inspired-ui.md). The scores below are
historical task evidence, not a rating of that redesign's elegance.

## What the comparisons changed

| Published pattern | Gap in the original preview | Decision for this task |
| --- | --- | --- |
| [Linear Inbox](https://linear.app/docs/inbox) separates priority work and supports unread-first ordering. | Every visit required scanning mixed statuses. A mistaken review lasted until reload. | Show remaining work, filter by state and advance through pending records. Offer one-step undo near the decision, including after the last match disappears. |
| [IBM Carbon data table](https://carbondesignsystem.com/components/data-table/usage/) groups search and filtering in a toolbar. | Text search alone could not isolate pending work. The phone layout put detail after the entire list. | Keep search and status together. Retain a list rather than adding table columns for three short reports. At phone widths, swap list and detail and restore the selected row on return. |
| [USWDS in-page navigation](https://designsystem.digital.gov/components/in-page-navigation/) links to headings and indicates the current location. | The contents links worked inside the guide, but reloading `#debris` opened the queue. Neither entry indicated position. | Resolve the view from the fragment before scrolling. Mark one current link using weight, underline and `aria-current`. Keep the two links in flow on small screens. |

The sources describe patterns, not head-to-head product tests. Undo and the
phone layout are local design choices. A two-section guide demonstrates the
behavior; an ordinary short article may not need a contents list at all.

## Scorecard

Each row has four checks in order, worth five points each. `1` means observed,
`0` means absent. Apply the same checks to both revisions.

| Area | Checks in order | Before | After |
| --- | --- | --- | --- |
| Visual hierarchy | Distinct page/section headings; one solid primary action; selected row signaled beyond color; status readable as text in both themes | `1111` 20 | `1111` 20 |
| Finding work | Search by title/trail; recover from no match; isolate pending work with a remaining count; reopen a filtered search by URL | `1100` 10 | `1110` 15 |
| Decision feedback | Update row and detail; prevent duplicate review; undo the last review even when the list empties; undo two reviews in sequence | `1100` 10 | `1110` 15 |
| Layout and focus | Three rows fit at 1280 × 800; no horizontal page overflow at 320 px; return to the selected row by keyboard; phone detail replaces rather than follows the list | `1110` 15 | `1111` 20 |
| Reading | Both headings linked; keyboard activation reaches the heading; one current contents link; reload a section URL into the correct view | `1100` 10 | `1111` 20 |

Two limitations remain: the URL identifies the example or chapter, not the
search, and only the latest decision is reversible. For a shared operational
queue, evaluate saved filters and a durable change history with real users.
The example intentionally resets local reviews on reload.

## Geometry and reproduction

Compare repository revision `e1ec014` with Design 7.19.0. Open each local
`plugins/ui-design/preview/index.html` in Edge 122.0.2365.106 on Windows at
100% zoom, default fonts, light theme, viewport height 800 CSS px. Starting
at the top, measure `getBoundingClientRect().bottom + scrollY` rounded to the
nearest CSS pixel. Measure `#search` and the last `.record` before selecting
anything, then `#review` after selecting “Loose bridge plank”.

| Width | Search bottom | Last row bottom | Review button bottom |
| ---: | ---: | ---: | ---: |
| 1280 | 482 → 408 | 734 → 716 | 656 → 580 |
| 768 | 452 → 410 | 756 → 720 | 664 → 571 |
| 390 | 468 → 346 | 746 → 680 | 1102 → 591 |
| 320 | 468 → 370 | 797 → 755 | 1178 → 616 |

These are document positions, not time savings. The old phone view already
scrolled on selection: at 320 px the button ended at viewport y=679 after
focus moved. The new detail view ends the button at y=616 without the list above it.

1. Search for `bridge`, then `Cedar Loop`, then a nonexistent name. Reset.
   Combine `bridge` with Reviewed: expect no matches, not completion.
2. Select Needs review and activate the bridge report. On a phone, return to
   the list and check focus and filter before reopening it. Review both pending
   records. Expect the second title, then “All reports reviewed” and focus on
   undo. Undo once: one pending record returns. Try a second undo.
3. Activate each guide link with Enter. Check focus, current link, reload and
   browser Back/Forward across the queue and guide. Test the final heading on
   a tall screen where it cannot scroll to the top.
4. Repeat in dark mode. At 320 px, double the root font size and check both
   examples for horizontal page overflow. Run `node src/check-design-contract.ts`
   from the repository for status contrast on resting, hover and selected rows.
