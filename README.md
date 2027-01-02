# AzSkills

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/azskills-hero-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/azskills-hero.svg">
  <img src="docs/assets/azskills-hero.svg" alt="AzSkills Wabi Press overview: a catalog of independent Codex plugins" width="100%">
</picture>

Version **7.20.5**. A catalog of independent Codex plugins, not one plugin with hidden modules.

Every plugin ships with its own manifest, skill entry, trigger description, reference closure, and icon. A single dispatcher entry only fires when a prompt names it or matches one broad description; independent plugins are matched directly, so capabilities stop being invisible to automatic routing. Plugins are grouped by the job a request asks for, and each group stays small enough to answer one kind of request, so grouping never hides a capability behind an unrelated name. `tools/catalog/plugins.json` is the distribution registry and `skills.json` stays the canonical module and alias source.

| Kind | Plugins | Count |
| :--- | :--- | :--- |
| Workflow | engineering, design, visual-assets, visual-production, writing | 5 |
| Standalone | autohotkey-dev, scriptcat-mod-dev, julia-dev, zig-dev, godot-dev, windhawk-mod-dev, winc-dev, raea-visual, brotato-wiki, brotato-mod-dev, academic-writing, sound, ppt | 13 |
| Standalone context integrations | context-mode, rtk, tokeneconomizer, headroom | 4 |

Each workflow plugin bundles the related contracts that a single job needs, and ships one router skill so selecting the plugin exposes every member contract:

| Plugin | Workflows | Focus |
| :--- | :--- | :--- |
| `engineering` | architecture, az-clean-code, delivery-loop, tool-integration, taste | Architecture, explicit code, unattended issue-to-merge delivery, verified setup, source-attributed decision notes, automatic native Codex goal selection, and judgment and collaboration hooks. |
| `design` | design-system, ui-design, diagrams, style-presets | Design systems, interface hierarchy, states, responsive behavior, motion, visual QA, technical diagrams, and named presets. |
| `visual-assets` | logo-generator, photo-abstract-editorial, scientific-figures | Logos, editorial image treatments, and verified scientific or medical figures. |
| `visual-production` | frontend-slides, scientific-presentation, remotion-production | Presentation and video quality umbrella: narrative, visual direction, rendered QA, and delivery; scientific presentations, HTML decks, Remotion video, and handoff to `raea-visual`. |
| `writing` | document-writing, localization, resume-evidence-workflow | GitHub READMEs, Steam Workshop pages, Brotato Wiki MediaWiki pages, medical manuscripts, game CSV localization, and evidence-backed resumes. |

The standalone plugins each package a focused, non-workflow capability with their own repository icon. `scriptcat-mod-dev` bundles `scriptcat-userscript` to author, review, test, and debug ScriptCat userscripts for page, background, and scheduled scripts; `julia-dev` keeps Julia package structure, type-stable performance, benchmarks, and reproducible research environments in one focused skill; `zig-dev` targets Zig 0.17.1 with official documentation, explicit ownership and I/O, version migration, builds, and executable examples; `godot-dev` keeps engine-specific Godot 3.x and 4.x write guidance out of the generic workflow plugins, with one skill per engine generation, and `windhawk-mod-dev` does the same for Windows mods. None ships a skill-folder view, so install them from the marketplace. `scriptcat-mod-dev`, `julia-dev`, `zig-dev`, `godot-dev`, `windhawk-mod-dev`, and `winc-dev` are affiliates of the `engineering` plugin.

`autohotkey-dev` is an independent Codex plugin in the AzSkills marketplace.
It follows the official AutoHotkey v1 and v2 docs. Configure only the executable
paths you need; a blank setting never triggers a system search.

`raea-visual` is a standalone specialist affiliated with `visual-production`.
Install both for RAEA work: `visual-production` sets the brief, story, visual
direction, quality gates, and delivery contract; `raea-visual` teaches the RAEA
workspace, frame-pure composition, GPU 3D, footage, sound, and rendering tools.
The umbrella routes to the specialist, and the specialist returns inspected
renders and check evidence to the umbrella. Installing these plugins does not
install the RAEA application or CLI.

`ppt` is a standalone presentation specialist affiliated with `visual-production`.
It owns evidence ledgers, takeaway-led storyboards, editable PPTX production,
paper talks, thesis defenses, template-safe revisions, speaker notes, and
true-size print posters. It distinguishes package checks from rendered and
target-application acceptance. Install it for PowerPoint work; the umbrella
keeps scientific communication and overall quality policy, while HTML-only
decks remain with `frontend-slides`. No renderer or presentation app is bundled.
Its icon uses the `Doc` corner badge. See the
[skill contract](plugins/ppt/skills/ppt/SKILL.md) and
[eight-source distillation](plugins/ppt/references/source-practices.md).

`sound` is a standalone audio specialist also affiliated with
`visual-production`. The umbrella keeps the story, visual direction, and
delivery contract; `sound` owns the audio layers and their evidence: SFX cue
sheets timed to real motion, recorded-effect sourcing with license filtering,
voice design and cloning, narration, timestamped transcription with optional
speaker separation, and loudness/true-peak measurement before delivery. It
pairs with `remotion-production` or `raea-visual` when the picture already has a
timeline.

[`brotato-mod-dev`](plugins/brotato-mod-dev/README.md) is an `engineering`
affiliate for Brotato mod development. It defaults to NewContentLoader and
includes a minimal CSV-localization mod, native resource and DLC guidance,
and checklists for runtime debugging, local co-op, and release packaging.

`brotato-wiki` is a standalone, read-only advisor affiliated with `writing`.
It reads Brotato Wiki pages, revisions, templates, and file metadata through a
minimal MediaWiki client with a PowerShell CLI, then helps prepare copyable
wikitext, diffs, and previews. It has no MCP server or page-write commands, and
the transport blocks wiki mutation actions. It can explain how the user can
apply changes manually in the browser, but it never publishes pages. Login
sessions use encrypted local storage. The plugin requires Python 3.10+ and
installs no packages.

`academic-writing` is a standalone specialist affiliated with `writing` too.
Writing keeps the journal-facing IMRAD and reporting-guideline contract for
medical manuscripts; `academic-writing` owns the cross-discipline paper
lifecycle around it: argument and gap definition, literature positioning with
a documented sweep, reference and number verification, results reporting,
reviewer-style critique, rebuttal letters, and academic prose polish. It
preserves the author's facts and terminology, never invents a citation or a
statistic, and treats the manuscript's design as the ceiling for claim strength.

## Install

Requires Node.js 22.18 or later (23.6+ on Node 23, which enabled type stripping mid-release), because the scripts run as native TypeScript.

See the [TypeScript migration inventory](docs/typescript-migration.md) for the
complete source classification, retained upstream JavaScript, browser generation,
and migration verification commands. Run `npm run build:browser` after editing
the browser preview's TypeScript source; `npm run check` detects stale output.

For the full catalog including hooks, use the Codex plugin marketplace:

```sh
codex plugin marketplace add https://github.com/CYoJkoY/AzSkills.git
```

For local context management and output reduction, see the
[Context Mode, RTK, Headroom and TokenEconomizer integration guide](docs/codex-context-integrations.md).

The Git repository publishes one root manifest pointing to the plugin bundles in `dist/azskills-marketplace/plugins/`. Build exports are not separate marketplaces. If `azskills` is already registered from Git, use `codex plugin marketplace upgrade azskills` instead of adding another source.

Install the plugins you need from the marketplace; each plugin carries a narrow description and is matched on its own. These plugins ship hooks: `engineering` (one dispatcher process per event that runs GPT with Taste steering on session start, request, subagents, and agent results; the delivery-state guard that permits reviewer sub-agents only inside a review window, auto-approves repeated reads, tests, and a goal's own `--allow` patterns, restarts a dead loop, and continues an active goal; and a `PreToolUse` guard that keeps Windows terminal work on PowerShell 7 by blocking `cmd`, `bash`, `sh`, `wsl`, Git Bash, and Windows PowerShell 5.1), `scriptcat-mod-dev` (a `UserPromptSubmit` pointer to its `scriptcat-userscript` skill), and `design`, `visual-assets`, and `visual-production` (a `UserPromptSubmit` pointer to their router skill when an English or Chinese prompt looks visual). Review and trust the hooks when prompted. Hooks require Node.js 22.18 or newer on PATH (23.6+ on Node 23) and support installation paths containing spaces. The engineering delivery hooks replay the original prompt when a tool call or final reply repeats, and keep an active goal in `.azflow/goal.json` running through transient retries, budget extensions, and bounded review repairs until it finishes or stalls. See [marketplace setup, upgrades, and hook trust](#independent-plugin-versions).

## Use

Engineering's [built-in workflow](plugins/engineering/references/workflow.md)
assesses each request before substantive work. For a genuinely multi-stage or
long-running task it instructs Codex to query and directly activate its native
goal tools, without requiring the user to invoke Goal mode manually. Small edits
and simple questions skip goals; existing goals, explicit opt-outs, pause, and
host restrictions remain authoritative. Set `AZSKILLS_AUTO_GOAL=0` to disable new
automatic selections. Hooks inject instructions; they do not themselves call
native goal APIs or prove that Goal mode has started.

The same workflow integrates decision notes adapted from
[czm15053/write-notes-like-deepseek](https://github.com/czm15053/write-notes-like-deepseek),
with [pinned provenance and adaptation details](plugins/engineering/references/source.md).
Startup/request hooks load the discipline and a validation baseline, subagent
hooks preserve parent ownership, and Stop offers one repair interruption for
new note errors. Usage docs explain current behavior and how to use it; decision
records preserve durable rationale and tradeoffs. Update the existing authoritative
document and link related material instead of writing the same content twice.
New decision records default to `docs/decisions` with the bundled lifecycle/class
templates; existing ADR conventions, `.agents/notes`, and explicit `AGENT_NOTE_ROOT`
settings remain supported. Set `AZSKILLS_NOTE_VALIDATION=external` before a request
to preserve another ADR schema and use its validator without bundled-schema Stop
interruptions. This is separate from the delivery-loop module's local azflow
goal runner, which is not native Codex Goal mode.

Ask naturally, for example:

- "Review the architecture of this application." matches the `engineering` plugin.
- "Refine the interface and add its motion." matches the `design` plugin.
- "Turn these findings into an HTML report." matches the `visual-production` plugin.
- "Make this demonstration video in RAEA." uses `visual-production` with `raea-visual`.
- "Write the README for this repository." matches the `writing` plugin.
- "Optimize this Julia simulation and package it for reproduction." matches the `julia-dev` plugin.
- "Migrate this Zig package to 0.17.1 and check allocation cleanup." matches the `zig-dev` plugin.
- "Verify this reference list and tighten my results section." matches the `academic-writing` plugin.
- "Add whooshes and clicks to this UI animation and master the mix." matches the `sound` plugin.
- "Turn this paper into a 12-minute editable PPTX with source figures, speaker notes, and a rendered review." matches the `ppt` plugin.

You may name a workflow such as `plugins/architecture/frontend` or a legacy name such as `frontend-architecture`; both resolve to the workflow plugin that owns the contract. Read [routing](skills/routing.md) for outcomes and modes; the [catalog index](skills/SKILL.md) lists every plugin.


Each catalog entry in `tools/catalog/plugins.json` carries its own semantic `version`, so a change to one plugin never republishes the others. Bumping `design` does not touch `engineering`, and an upgrade only refreshes the plugins that actually moved. When a stored installation still reports an older version, it is usually one plugin that was never rebuilt rather than the whole catalog.

Bump one plugin, rebuild only that plugin under `dist/azskills-marketplace/plugins/<id>` and `dist/zips/<id>.zip`, then refresh the root marketplace manifest; every other plugin keeps its version, directory, and archive byte for byte:

```sh
node src/bump-plugin.ts <plugin-id> <major|minor|patch|x.y.z> [--dry-run] [--no-verify]
```

`--dry-run` prints the version change without writing, and `--no-verify` skips the isolated `check-marketplace.ts` and `test-package-plugin.ts` re-run. To compare a fresh build with published bundles, use `node src/package-plugin.ts --output <fresh-directory>`. This does not change the registered marketplace.

## Workflow contracts

These contracts are ordinary Markdown files. Each one is the workflow that its plugin ships, and it retains the domain workflow and output gates.

Starting an interface without a design system? The [default UI baseline](plugins/ui-design/references/default-ui-baseline.md) turns the primary task into a layout, token set, and interaction model. Open the [interactive preview](plugins/ui-design/preview/index.html) from a local checkout or installed Design plugin to try both example layouts.

The [UI benchmark](plugins/ui-design/references/ui-benchmark.md) compares those examples with Linear, Carbon and USWDS, with before-and-after scores and steps to reproduce the findings.

For a visual starting point, open the [preset catalog](plugins/style-presets/references/catalog.md)
or the [interactive style and loader gallery](plugins/style-presets/assets/gallery.html).
Say "show the style catalog", "use BioRender style", or "add a CSS loader";
the request resolves to the owning workflow. Medical or research drawing
requests select [Scientific Figures](skills/modules/scientific-figures.md),
also available as `sciprism-svg`. Its [runnable pipeline](plugins/scientific-figures/references/pipeline.md)
turns scene JSON into editable SVG and checks the result.

<!-- SKILL-CATALOG:START -->
| Family | Module | Modes | Focus |
| :--- | :--- | :--- | :--- |
| Architecture | [`architecture`](skills/modules/architecture.md) | runtime, frontend, migration, review | Runtime, frontend stack, persistence, and process boundaries. |
| Interface | [`design-system`](skills/modules/design-system.md) | ingest, author, migrate, audit | docs/DESIGN.md ingestion, normalization, provenance, and verification. |
| Interface | [`ui-design`](skills/modules/ui-design.md) | build, refine, review, system, motion, motion-review, motion-audit, motion-pattern, svg | Interface hierarchy, components, states, responsive behavior, visual QA, motion construction, review, audit, patterns, and SVG animation. |
| Interface | [`diagrams`](skills/modules/diagrams.md) | architecture, workflow, sequence, dataflow, lifecycle, erd, tree, class, timeline, waterfall, review, codebase | Technical diagrams as native vector artifacts: type selection from relationships, complexity budget, orthogonal connector routing, label clearance, and rendered verification. |
| Visual | [`logo-generator`](skills/modules/logo-generator.md) | mark, character, system | Logos, product marks, character marks, and identity systems. |
| Visual | [`photo-abstract-editorial`](skills/modules/photo-abstract-editorial.md) | treatment, audit | Photograph-preserving abstract editorial diptychs. |
| Production | [`frontend-slides`](skills/modules/frontend-slides.md) | new, convert, enhance, report | Responsive HTML reports, fixed-stage presentations, and rendered QA. |
| Production | [`scientific-presentation`](skills/modules/scientific-presentation.md) | poster, conference, competition, defense, review | Scientifically rigorous research posters and presentations with evidence-led narrative and discipline-aware visual systems. |
| Production | [`remotion-production`](skills/modules/remotion-production.md) | video, data, 3d, ui-showcase, motion, av | Deterministic programmatic video and render delivery. |
| Publishing | [`document-writing`](skills/modules/document-writing.md) | readme, readme-rewrite, readme-audit, steam-player, steam-developer, steam-audit, wiki-write, wiki-translate, wiki-audit, manuscript-write, manuscript-audit, manuscript-revise | GitHub README architecture, visuals, links, QA, Steam Workshop BBCode, Brotato Wiki MediaWiki pages, medical manuscripts, and bilingual delivery. |
| Publishing | [`localization`](skills/modules/localization.md) | translate, audit | Game CSV localization with locale completeness and markup safety. |
| Career | [`resume-evidence-workflow`](skills/modules/resume-evidence-workflow.md) | evidence, tailor, review | Career evidence, requirement alignment, and editable resume delivery. |
| Operations | [`tool-integration`](skills/modules/tool-integration.md) | install, verify, troubleshoot, remove | Connect AzSkills to the Codex marketplace with verified setup and version workflows. |
| Operations | [`delivery-loop`](skills/modules/delivery-loop.md) | init, plan, work, review, ship, recover, goal | Unattended issue-to-merge delivery with touch-scope leases, worktree isolation, enforced commit and PR standards, independent Elephant-Goldfish review, gated auto-merge, and a long-horizon goal run. |
| Operations | [`taste`](skills/modules/taste.md) | main, subagent, independent | Judgment, collaboration, and execution behavior automatically supplied by Codex hooks. |
| Architecture | [`az-clean-code`](skills/modules/az-clean-code.md) | write, review, refactor, style | Explicit code, flat control flow, reuse, code style consistency, and business data externalized before coding. |
| Interface | [`style-presets`](skills/modules/style-presets.md) | catalog, apply, loaders, audit | Named visual presets, keyword triggers, preset token packs, and loading indicators. |
| Visual | [`scientific-figures`](skills/modules/scientific-figures.md) | redraw, author, verify | Medical and scientific schematics, faithful redraws, editable SVG, and deterministic figure verification. |
<!-- SKILL-CATALOG:END -->

## Legacy names

<!-- SKILL-ALIASES:START -->
| Alias | Module | Mode |
| :--- | :--- | :--- |
| `application-architecture` | [`architecture`](skills/modules/architecture.md) | runtime |
| `frontend-architecture` | [`architecture`](skills/modules/architecture.md) | frontend |
| `ui-aesthetics` | [`ui-design`](skills/modules/ui-design.md) | refine |
| `ui-ux-design-intelligence` | [`ui-design`](skills/modules/ui-design.md) | review |
| `ui-motion-review` | [`ui-design`](skills/modules/ui-design.md) | motion-review |
| `ui-motion-audit` | [`ui-design`](skills/modules/ui-design.md) | motion-audit |
| `rare-ui-motion` | [`ui-design`](skills/modules/ui-design.md) | motion-pattern |
| `svg-animation` | [`ui-design`](skills/modules/ui-design.md) | svg |
| `ip-as-logo` | [`logo-generator`](skills/modules/logo-generator.md) | character |
| `l13n` | [`localization`](skills/modules/localization.md) | translate |
| `biorender` | [`style-presets`](skills/modules/style-presets.md) | apply |
| `biorender-style` | [`style-presets`](skills/modules/style-presets.md) | apply |
| `cobalt-kit` | [`style-presets`](skills/modules/style-presets.md) | apply |
| `css-loaders` | [`style-presets`](skills/modules/style-presets.md) | loaders |
| `style-catalog` | [`style-presets`](skills/modules/style-presets.md) | catalog |
| `sciprism-svg` | [`scientific-figures`](skills/modules/scientific-figures.md) | redraw |
| `readme-craft` | [`document-writing`](skills/modules/document-writing.md) | readme |
| `readme-rewrite` | [`document-writing`](skills/modules/document-writing.md) | readme-rewrite |
| `steam-mod-page` | [`document-writing`](skills/modules/document-writing.md) | steam-player |
| `ui-motion` | [`ui-design`](skills/modules/ui-design.md) | motion |
| `ui-motion-build` | [`ui-design`](skills/modules/ui-design.md) | motion |
| `sci-figure` | [`scientific-figures`](skills/modules/scientific-figures.md) | author |
<!-- SKILL-ALIASES:END -->

The terminal preview is a contributor view of the contract catalog; it is not the client plugin panel.

Report bugs or propose plugin improvements through the repository issue templates. Keep each plugin self-contained, version changed contracts, and verify portable links and migration behavior before submitting changes.

## Support

Support maintenance of the plugins, references, and tooling.

[Support AzSkills](https://cyojkoy.github.io/Payment/)

<a href="https://cyojkoy.github.io/Payment/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/support-cta-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/readme/support-cta.svg">
    <img src="docs/assets/readme/support-cta.svg" alt="Support AzSkills" width="640">
  </picture>
</a>
