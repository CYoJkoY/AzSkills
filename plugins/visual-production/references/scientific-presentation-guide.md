# Scientific presentation design and production standard

Use this standard with the
[`scientific-presentation` contract](../../../skills/modules/scientific-presentation.md).
The contract defines the workflow and acceptance gates; this reference turns
them into project-level design constraints and review checks.

## Constraint levels

Apply rules at three levels:

| Level | Covers | Rule |
| :--- | :--- | :--- |
| P0 — integrity and access | Scientific meaning, legibility, source traceability, file integrity | Mandatory. A visual choice never overrides it. |
| P1 — design system | Grid, type hierarchy, color roles, figures, deck continuity | Follow by default. Record a concrete content, discipline, venue, or accessibility reason for an exception. |
| P2 — creative direction | Composition, illustration, decoration, transitions | Adapt to the project while preserving P0 and P1. |

Use this order when making a design decision: scientific meaning, information
hierarchy, visual order, chart readability, deck consistency, then individual
stylistic expression.

## Project design tokens

Before producing pages, create a compact project configuration. It records
decisions; it does not prescribe one universal palette or visual style.

```yaml
project_design_system:
  version: "1.0"
  canvas:
    type: scientific_presentation
    aspect_ratio: "16:9"
    width_in: 13.333
    height_in: 7.5
  layout:
    grid_columns: 12
    horizontal_margin_in: 0.55
    vertical_margin_top_in: 0.40
    vertical_margin_bottom_in: 0.35
    spacing_unit_pt: 8
    alignment: grid_based
  typography:
    max_font_families: 2
    title_pt: [28, 34]
    subtitle_pt: [22, 26]
    body_pt: [18, 22]
    chart_label_pt: [12, 16]
    source_pt: [9, 11]
    body_alignment: left
  color:
    theme: project_specific
    semantic_roles: [background, surface, primary_text, secondary_text, accent, data_series, semantic]
    fixed_palette: false
  composition:
    one_primary_focus: true
    maximum_hierarchy_levels: 3
    consecutive_identical_compositions: 2
    decorative_elements: purpose_required
  scientific_integrity:
    preserve_source_data: true
    preserve_axis_semantics: true
    distinguish_hypothesis_from_evidence: true
    cite_external_assets: true
  delivery:
    formats: [pptx, pdf]
    inspect_font_fallback: true
    inspect_overflow: true
    inspect_rendered_pages: all
```

The values above are starting defaults for a 16:9 talk, not universal
requirements for posters, unusual venues, or accessibility needs. Set poster
dimensions to the actual print size. Keep role meanings stable even when the
project chooses different color values. An exception changes a value only when
the project records why the default would reduce comprehension or fail the
delivery context.

## Canvas, grid, and composition

- For an unspecified talk format, use a 16:9 canvas (13.333 × 7.5 in), 12
  columns, 0.55 in horizontal safe margins, 0.40 in top and 0.35 in bottom
  margins, and 8 pt base spacing. Use 4 pt adjustments only for optical tuning.
- Align titles, figures, captions, and related modules to shared grid lines.
  Keep repeated elements on stable guides; do not position a page by eye when
  the grid can express its hierarchy.
- Give each slide one primary focus and one evidence area, with no more than
  three competing hierarchy levels. Related multi-panel figures can form one
  evidence area. Leave intentional space and do not fill it with decoration.
- Do not use the same complete composition on three consecutive slides. Reuse
  chart styles, title alignment, page numbers, and other system elements for
  continuity; vary the content arrangement to suit the evidence.
- Use a full-bleed cover, mechanism plate, or section divider only when the
  content benefits from it; record why it crosses a safe margin.

## Type and color

- Use one primary Chinese type family and at most one complementary Latin
  family; keep the total to two families where available. Check substitution on
  the target presentation system.
- Start with these 16:9 talk sizes: cover title 32–42 pt, slide title 28–34 pt,
  section heading 22–26 pt, body 18–22 pt, chart title 16–20 pt, chart labels
  12–16 pt, supporting text 12–14 pt, and sources 9–11 pt. Increase sizes when
  projection distance, audience, or print dimensions require it. Never solve
  overflow by shrinking below a readable size; edit, rearrange, or split the
  content instead.
- Keep titles to two lines where possible. Use left alignment for body text,
  natural line spacing (begin around 1.2–1.45×), and restrained weight and
  color changes. Prevent isolated words, awkward breaks, collisions, and text
  pressed against borders.
- Define project-specific roles for background, surface, primary and secondary
  text, accent, data series, and semantic status. Keep data mappings stable;
  distinguish categories with labels, shapes, line styles, or patterns as
  needed, not color alone.
- Do not use high-saturation or fluorescent colors as large backgrounds. Keep
  the accent area at or below 10% of a typical slide unless the data or a
  deliberate full-page visual requires more. A gradient, shadow, glow, border,
  or rounded container must clarify grouping or meaning; otherwise omit it.
- For digital text, use WCAG contrast ratios as a baseline: 4.5:1 for normal
  text and 3:1 for large text. Also inspect projection and print output; a
  numeric screen ratio does not establish legibility in every venue.

## Composition and visual references

Use typography, scale, alignment, image choice, and whitespace to establish
reading order. Asymmetric balance is acceptable when the visual weight remains
stable. Let an informative research image or figure lead when it carries the
evidence. Keep decorative elements only when their purpose is apparent.

Reject generic AI styling as a default: repeated three-card rows, a card for
every content block, blue-purple gradients, glass effects, abstract technology
backgrounds, unrelated 3D forms, ornamental rules and glows, and icon clusters
that add no information. A technique is allowed when it serves the research
and the page composition, rather than being applied by habit.

When visual references are needed, prioritize: (1) high-quality scientific
journals for figures and scientific expression; (2) strong research conference
posters for information density and structure; (3) awarded research competition
work for narrative and results; (4) information design for hierarchy and data
display; (5) editorial publishing for type and whitespace; (6) technology
products for contemporary details. Dribbble and Behance may inspire a detail;
their popular treatments are not scientific presentation templates.

## Evidence first

Before styling, map the research question to methods, results, interpretation,
and contribution. Keep the distinction between observation, interpretation,
hypothesis, and future work visible. An attractive page cannot compensate for
an unsupported claim.

Treat data integrity and claim accuracy as hard gates. Preserve source values,
scales, statistical definitions, experimental conditions, and image meaning.
Do not hide unfavorable results, alter an axis to exaggerate an effect, or
present a hypothesis as an observation. Keep image provenance and the boundary
of a claim visible where the audience needs them.

For each result page, confirm that its title states the finding, its figure
shows the relevant evidence, and its explanation tells the audience how to
interpret the evidence. Retain important conditions and limitations close to
the claim.

## Match the reading situation

- **Poster:** design for independent scanning. Make the central finding and reading path obvious, keep figure labels readable at print size, and include concise sources and author details.
- **Talk or defense:** design for spoken explanation. Give each page one dominant purpose, sequence complex mechanisms and results only when staging improves comprehension, and move useful secondary evidence to backup pages.
- **Competition:** make the need, gap, innovation, validated achievement, and application value easy to find. Use the official rubric to choose emphasis. Separate completed results from future plans and give the strongest pages more visual space.

## Use visuals as evidence or explanation

Treat original experimental images, explanatory schematics, and context images
as different asset types. Preserve provenance and meaningful scale in research
images. Label conceptual diagrams and illustrative assets. Use a chart that
matches the data: show distributions as distributions, trends as trends, and
relationships without implying causation. Keep repeated group colors and panel
labels stable across a project.

For charts, include the title or conclusion, axes, units, legend, sample size,
uncertainty definition, statistical marks, source, and experimental conditions
when relevant to the chart and method. Prefer clear two-dimensional forms;
avoid three-dimensional effects, heavy grids, decorative axes, and backgrounds
that compete with data. Align panel labels, type, and line weights across a
multi-panel figure. Keep mechanism diagrams explicit about entities, direction,
relation types, and which links are established or proposed.

Let composition follow each page's job. A context photograph, a process route,
a large results figure, a comparison, or a mechanism diagram can each be the
focal point. Shared typography, spacing, and figure conventions create
continuity without repeating one layout on every page.

## Check presentation access and portability

Test chart labels and body text at projected or printed size. Keep sufficient
contrast, distinguish groups with more than color alone, preserve logical
reading order, and add alternative text where the format supports it. Check
specialized fonts, Greek letters, formulas, subscripts, media, links, and
animations on the target presentation setup. Inspect both the editable source
and exported PDF when both are delivered.

Render the complete presentation after the last content or style change. Review
every slide in a thumbnail sequence for rhythm, repeated layouts, and missing
pages; inspect individual rendered slides for clipping, overlap, font fallback,
chart distortion, image quality, and legibility. At minimum, examine the cover,
densest text page, most complex chart, most image-heavy page, mechanism page,
and conclusion at presentation size. A sample review does not replace the
complete thumbnail pass.

## Acceptance score and blocking defects

Score the finished deck out of 100:

| Dimension | Points |
| :--- | ---: |
| Scientific accuracy | 25 |
| Research logic and narrative | 20 |
| Composition and layout | 15 |
| Charts and research imagery | 15 |
| Color and typography | 10 |
| Deck consistency | 5 |
| Presentation experience | 5 |
| File quality | 5 |
| **Total** | **100** |

Use 90–100 for excellent, 85–89 for acceptable with minor non-critical defects,
80–84 for revision, and below 80 for rejection. The score cannot override a
blocking defect: a material scientific error, a missing page, severe text
overflow, or a distorted chart means the deck is not ready to deliver.

## Production sequence

1. Receive research materials, audience, presentation type, duration or print
   dimensions, format, and evaluation criteria.
2. Map the research argument and evidence before styling.
3. Record project design tokens and choose a research-specific visual direction.
4. Select page compositions from the evidence; build and review key pages to
   establish the visual system.
5. Complete the deck, then run the scientific, layout, visual, and rendered
   presentation reviews.
6. Deliver the requested editable file and PDF when useful, with the acceptance
   score and unresolved defects.

## Reference sources

Consult current source requirements for context; these examples do not replace
the constraints set by the conference, journal, institution, or venue:

- Nature, [Research figure guide](https://research-figure-guide.nature.com/figures/preparing-figures-our-specifications/).
- Harvard Catalyst, [Visualize science and Assertion-Evidence slides](https://catalyst.harvard.edu/writing-communication-center/visualize-science/slides/).
- NIH, [Creating a scientific poster](https://www.training.nih.gov/creating-a-scientific-poster/).
- Microsoft Support, [Make PowerPoint presentations accessible](https://support.microsoft.com/en-us/accessibility/powerpoint/make-powerpoint-presentations-accessible-to-people-with-disabilities).
- Duke University research cited by the supplied brief, [Scientific presentation design and data presentation](https://pmc.ncbi.nlm.nih.gov/articles/PMC12826339/).
