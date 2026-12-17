---
name: scientific-presentation
description: Design scientifically rigorous research posters, academic presentations, competition defenses, and thesis talks with evidence-led narrative and discipline-aware visual systems.
version: 2.0.1
status: module
family: production
modes: [poster, conference, competition, defense, review]
---

# Scientific Presentation

Turn research into a clear, credible visual argument. Use this contract for the
scientific communication layer; use `frontend-slides` when the deliverable is
an HTML deck or reading-first report. For editable PPTX, template-safe defense
decks, or print production, hand off to the separately installed `ppt` specialist
when available; otherwise use the requested native presentation tool. This
contract keeps scientific communication and review policy; `ppt` owns the
source ledger, page briefs, editable objects, and final-file acceptance evidence.

## Contract

- Use when: creating or reviewing scientific posters, academic talks, research competition decks, thesis defenses, or innovation-project presentations.
- Do not use when: the presentation is unrelated to research, or the request is only to author a standalone scientific figure.
- Owns: scientific integrity, evidence-led story, scenario-specific information architecture, discipline-aware visual direction, research-chart and image standards, and final scientific presentation review.
- Inputs: research sources and data, audience, occasion, duration or print size, evaluation criteria, discipline, delivery format, and required assets.
- Outputs: a research-specific brief and sequence, designed presentation or poster, source-aware figures, and review findings for the requested format.
- Compose with: `frontend-slides` for HTML decks and reports; `scientific-figures` for scientific schematics and faithful figure redraws; `design-system` when an authoritative DESIGN.md applies.
- Gates: preserve source meaning and uncertainty; distinguish evidence from hypothesis and plans; make the story and figures readable in the actual presentation or print context; verify final-format rendering and sources.

Shared rules R01-R12 apply. Read [SKILL-SYSTEM.md](../SKILL-SYSTEM.md); visual extensions are in [design-intelligence.md](../../docs/design-intelligence.md).

## Modes

| Mode | Use when | Workflow | Output |
| :--- | :--- | :--- | :--- |
| `poster` | A scientific poster must work without a live narrator | Set print canvas, self-guided reading path, conclusion, evidence, and contact/source details | Independently readable research poster |
| `conference` | An academic talk communicates research to peers | Build a concise claim sequence and prioritize methods, results, limits, and discussion | Timed research presentation |
| `competition` | A project must persuade a judging panel | Align the story to evaluation criteria; establish need, gap, innovation, validated outcomes, and application value | Competition or innovation-project deck |
| `defense` | A thesis or dissertation must demonstrate research quality | Preserve the research questions, method, evidence chain, contribution, limitations, and future work | Defense presentation and optional backup slides |
| `review` | An existing scientific deck or poster needs quality review | Audit science, narrative, figures, access, rendering, and delivery; rank consequential defects | Evidence-based review and prioritized repairs |

## Workflow

### 1. Establish the evidence and occasion

Identify the research question, why it matters, method, strongest results,
supported conclusion, contribution, audience, presentation time or print size,
delivery format, and any rubric. Trace claims and figures to supplied sources.
Use the research's real logic rather than forcing a generic linear outline.

### 2. Write the argument before the pages

For each section, state the question it answers, the claim, its evidence, and
what the evidence means. Sequence pages so each advances or connects the
research story. A result page uses a conclusion-led title and pairs the claim
with data or imagery and a concise interpretation; state a material boundary
where the result could otherwise be overstated.

Match the structure to the mode. Posters need a visible conclusion, clear
reading order, figure references, concise sources, and author/contact details;
use a QR code only when it provides a useful route to the paper or supplement.
Talks and defenses follow the spoken argument and may keep supporting detail in
backup slides. Competitions address the judging criteria, not only technical
details.

### 3. Define the project design system

Before building pages, record project tokens for canvas, grid and margins,
spacing, type roles, background and text roles, accents, data series, semantic
states, image treatment, and chart language. Choose values from the discipline,
subject, real assets, audience, and venue. Keep semantic color mappings stable
throughout the deck; do not impose one palette or one template on every field.

Use 16:9 (13.333 x 7.5 in) for talks unless the venue specifies otherwise.
Use a 12-column grid, 0.55 in horizontal margins, 0.40 in top and 0.35 in
bottom margins, and 8 pt spacing increments as starting defaults. The detailed
guide gives initial type scales and controlled exceptions. Vary composition to
fit the evidence while keeping shared typography, alignment logic, and figure
language stable. Avoid repeating the same composition three slides in a row.

### 4. Design evidence, imagery, and text

- Choose charts for the data and research question. Preserve individual observations where useful; use distribution, trend, relationship, spatial, or process views only when they represent the evidence faithfully.
- Preserve values, scales, units, sample sizes, uncertainty, statistical marks, and relevant experimental conditions. Do not truncate or transform axes to exaggerate effects, hide inconvenient results, or imply causation from association.
- Keep experimental images faithful and traceable. Use schematics to explain, original research images to evidence, and contextual photographs to establish setting. Label conceptual and AI-generated illustrations so they cannot be mistaken for observed data or validated mechanism.
- Use a conclusion-led title, short explanation, and legible methods, labels, units, sources, and caveats. Density follows the reading situation; do not shrink type or omit necessary context merely to fit a fixed word count.
- Assign stable meanings to group and status colors; pair color with labels, shape, line, or pattern when needed. Check contrast and projection or print appearance.

### 5. Build and verify the deliverable

Use host specifications for aspect ratio, slide count, timing, and poster size.
Without a supplied slide ratio, use 16:9 for talks; create posters at the actual
print dimensions, never by stretching a slide deck. Keep charts and text
editable where practical, use vector art for suitable diagrams, and use
sufficient-resolution original photographs and microscopy images.

Check scientific symbols, subscripts, fonts, links, media, animation, reading
order, text contrast, image alt text where supported, and compatibility on the
target presentation setup. Export both PPTX and PDF when that serves delivery or
review. Render every slide and inspect both the full-deck thumbnail sequence
and the pages with the densest text, most complex chart, most images, mechanism,
cover, and conclusion. Check clipping, overlap, font substitution, image
distortion, readability at viewing distance, and source traceability. Motion
should reveal a complex relationship or evidence in a useful sequence; keep it
consistent and nonessential to understanding.

## Quality gates

- [ ] Claims, data, images, methods, and sources remain faithful to the research record.
- [ ] Observations, interpretation, hypotheses, and planned work are distinguishable; evidence does not claim more than it supports.
- [ ] The narrative fits the occasion and every page advances a clear purpose.
- [ ] Charts answer a scientific question and preserve relevant scales, units, sample sizes, uncertainty, and conditions.
- [ ] The visual system fits the subject, keeps data encodings consistent, and uses effects only when they help understanding.
- [ ] Text, figures, reading order, and contrast work at real viewing or print size and do not rely on color alone.
- [ ] Project design tokens define canvas, layout, typography, color roles, and figure language; exceptions have a content or venue reason.
- [ ] The complete deck has been rendered and reviewed as both individual pages and a thumbnail sequence; the requested final format and its sources and assets are traceable.

For internal review, score scientific accuracy (25), research logic and narrative (20), composition and layout (15), charts and research imagery (15), color and typography (10), deck consistency (5), presentation experience (5), and file quality (5). A score of 80-84 requires revision; 85-89 is acceptable with only minor defects; 90-100 is excellent; below 80 is rejected. A material scientific error, missing page, severe overflow, or distorted chart blocks delivery regardless of score.

Read [the detailed production standard](../../plugins/visual-production/references/scientific-presentation-guide.md) for P0/P1/P2 rules, token schema, layout and typography defaults, visual reference priorities, and the complete review rubric.

## Output contract

```text
Mode and audience:
Research claim and evidence sequence:
Visual direction:
Figure, image, and source plan:
Deliverable and rendered review:
Scientific or technical limits:
```

## References

- [scientific-presentation-guide.md](../../plugins/visual-production/references/scientific-presentation-guide.md) - detailed content, figure, layout, accessibility, and delivery guidance adapted from the provided design briefs.
- [frontend-slides.md](frontend-slides.md) - HTML deck and responsive report implementation.
- [scientific-figures.md](scientific-figures.md) - scientific schematic and figure authoring.
