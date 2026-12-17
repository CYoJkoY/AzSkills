# Editable PPTX and template-safe production

## Choose the route by the deliverable

Discover host tools and dependencies instead of assuming global installs.
Use a supported presentation API, an available PPTX library, or authorized
PowerPoint automation. This plugin does not bundle a renderer or prescribe an
upstream installation script. Check the tool's current documentation before
using its export or rendering APIs.

| Need | Preferred route | Check explicitly |
| :--- | :--- | :--- |
| New editable deck | Native text, shapes, tables and source-data charts | Editing scope and chart data survive export |
| Exact institutional template | Clone native template pages and fill mapped objects | Layouts, masters, relationships, theme and notes remain valid |
| SVG-authored design | Convert supported elements to native objects, preserve complex evidence as assets | Font fidelity, unsupported SVG features and resulting editability |
| Equations | Native math if supported; otherwise faithful vector math with retained source | Symbols/glyphs render correctly; noneditable math is disclosed |
| Explicit image-only request | Page images assembled into the requested format | Clearly report image-only editing limits |

A whole-slide image in a PPTX is not an editable deck. Nor does embedding an SVG
automatically make its text or chart series editable. Preserve original photos,
microscopy, simulation fields, and experimental images; never generatively
"repair" their labels or invent data. Keep native charts when useful, and test
the target application instead of assuming every chart survives conversion.

## Design baseline and execution

Record actual canvas, grid/margins, type roles, font availability/fallbacks,
semantic colors and data-series mapping, image treatment, chart styles, math
policy, and editable exceptions. This serves the strategist/executor handoff;
re-read it and the page brief per page. Do not maintain a separate drifting
`spec_lock` when the existing project baseline already owns those values.

Default talks to 16:9 unless venue or template says otherwise. Body type around
20 pt or larger and compact source text around 12-14 pt are starting checks,
not universal scales. Fix crowding by cutting/reflowing/splitting rather than
shrinking meaningful content. Use a restrained, high-contrast palette and
stable semantic color mappings; do not impose white/navy or one font on a
requested institutional style. Test multilingual glyphs and mathematical fonts.
Alternate compositions for evidence and speaking rhythm without changing the
shared visual grammar. Animation must explain sequence, not carry essential
information absent from the static export.

## Existing-template edits

1. Keep the original. Inspect canvas, masters, layouts, native objects, fonts,
   relationships, notes, comments, media, navigation states, and repeated text.
2. Dump text with slide/object IDs before replacing it. Map content slots to
   source claims and identify the target pages; never search-replace blindly
   across an entire deck.
3. Clone representative native pages, then fill mapped objects. Preserve run
   styles and paragraph structure. Exact match is useful for short tags;
   body text often spans runs and needs a controlled partial match or full
   object replacement after inspection. Assert the expected replacement count.
4. Preserve aspect ratios and intended source crops. Ensure cloned slides keep
   valid media/chart/notes relationships and active navigation states.
5. Scan both overflow and stale text: old authors, dates, institutions, claims,
   references, sample labels, hidden placeholders, and inherited comments.
   Do not erase intentional notes or attribution simply because it is old.
6. Export a new named output and render that exact output. Keep one designated
   final path; do not pick a final version just by modification time.

## Final-file boundary

Intermediate SVG/HTML previews do not establish PPTX fidelity. Render from the
final PPTX using an available target application or conversion route, record
which one, and inspect its output. A LibreOffice render does not prove native
PowerPoint animation playback or Google Slides import fidelity. If the target
application is unavailable, deliver only with that limitation explicitly stated;
if no renderer is available, visual acceptance remains blocked, not passed.
