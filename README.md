# AzSkills

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/azskills-hero-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/azskills-hero.svg">
  <img src="docs/assets/azskills-hero.svg" alt="AzSkills Wabi Press overview: a catalog of independent Codex plugins" width="100%">
</picture>

Version **7.20.4**. A catalog of independent Codex plugins, not one plugin with hidden modules.

Every plugin ships with its own manifest, skill entry, trigger description, reference closure, and icon. A single dispatcher entry only fires when a prompt names it or matches one broad description; independent plugins are matched directly, so capabilities stop being invisible to automatic routing. Plugins are grouped by the job a request asks for, and each group stays small enough to answer one kind of request, so grouping never hides a capability behind an unrelated name. `tools/catalog/plugins.json` is the distribution registry and `skills.json` stays the canonical module and alias source.

| Kind | Plugins | Count |
| :--- | :--- | :--- |
| Workflow | engineering, design, visual-assets, visual-production, writing, delivery-loop | 6 |
| Standalone | scriptcat-mod-dev, godot-3-dev, windhawk-mod-dev | 3 |

Each workflow plugin bundles the related contracts that a single job needs, and ships one router skill so selecting the plugin exposes every member contract:

| Plugin | Workflows | Focus |
| :--- | :--- | :--- |
| `engineering` | architecture, az-clean-code, tool-integration, taste | Runtime, frontend stack, persistence, process boundaries, explicit code, code style consistency, AI client setup, and judgment and collaboration behavior. |
| `design` | design-system, ui-design, style-presets | Design systems, interface hierarchy, states, responsive behavior, motion, visual QA, and named presets. |
| `visual-assets` | logo-generator, photo-abstract-editorial, scientific-figures | Logos, editorial image treatments, and verified scientific or medical figures. |
| `visual-production` | frontend-slides, remotion-production | Responsive HTML reports, fixed-stage presentations, and deterministic video. |
| `writing` | document-writing, localization, resume-evidence-workflow | GitHub READMEs, Steam Workshop pages, game CSV localization, and evidence-backed resumes. |
| `delivery-loop` | delivery-loop | Unattended issue-to-merge delivery with touch-scope leases, worktree isolation, enforced commit and PR standards, independent Elephant-Goldfish review, gated auto-merge, a plugin-native long-horizon goal run that works without Goal mode, and a locked configuration command. |

The standalone plugins each wrap an upstream tool or a focused, non-workflow capability with their own repository icon. `scriptcat-mod-dev` bundles `scriptcat-userscript` to author, review, test, and debug ScriptCat userscripts for page, background, and scheduled scripts; `godot-3-dev` and `windhawk-mod-dev` keep their engine- and platform-specific write guidance out of the generic workflow plugins. None ships a skill-folder view, so install them from the marketplace. `scriptcat-mod-dev`, `godot-3-dev`, and `windhawk-mod-dev` are affiliates of the `engineering` plugin.

## Install

Requires Node.js 22.18 or later (23.6+ on Node 23, which enabled type stripping mid-release), because the scripts run as native TypeScript.

Install selected workflow plugins as skill folders:

```sh
node src/install-skills.ts --tool codex --mode project --project /path/to/project --plugin engineering,design --dry-run
node src/install-skills.ts --tool codex --mode project --project /path/to/project --plugin engineering,design --yes
```

Each selected plugin becomes `/path/to/project/.agents/skills/<id>/SKILL.md` with its own reference closure. A module id such as `ui-design` installs the workflow plugin that owns it, so old names keep working. Use `--all-plugins` for every workflow plugin, `--mode user` for the client user directory, `--target <skills-root>` to override the destination, or `--list` to see supported clients. Running without arguments opens a client-selection prompt. Bare installs select all workflow plugins.

For the full catalog including hooks, use the Codex plugin marketplace:

```sh
node src/package-plugin.ts --output /path/to/fresh/exports
codex plugin marketplace add /path/to/fresh/exports/azskills-marketplace
```

```sh
codex plugin marketplace add https://github.com/CYoJkoY/AzSkills.git
```

The Git repository is a ready-to-use marketplace: it publishes the built catalog at `dist/azskills-marketplace/`, with a root manifest that points to it. The build writes `azskills-marketplace/.agents/plugins/marketplace.json` plus one self-contained directory per plugin under `plugins/<id>/`, and deterministic archives under `zips/<id>.zip`. Install the plugins you need from the marketplace; each plugin carries a narrow description and is matched on its own. These plugins ship hooks: `engineering` (GPT with Taste steering on session start, request, subagents, and agent results, plus a `PreToolUse` guard that keeps Windows terminal work on PowerShell 7 by blocking `cmd`, `bash`, `sh`, `wsl`, Git Bash, and Windows PowerShell 5.1), `godot-3-dev` (the standalone Godot 3.x write guard and verifier), `delivery-loop` (delivery-state guard that permits reviewer sub-agents only inside a review window, auto-approves repeated reads, tests, and a goal's own `--allow` patterns, restarts a dead loop, and continues an active goal), `scriptcat-mod-dev` (a `UserPromptSubmit` pointer to its `scriptcat-userscript` skill), and `design`, `visual-assets`, and `visual-production` (a `UserPromptSubmit` pointer to their router skill when an English or Chinese prompt looks visual). Review and trust the hooks when prompted. Hooks require Node.js 22.18 or newer on PATH (23.6+ on Node 23) and support installation paths containing spaces. The `delivery-loop` hooks replay the original prompt when a tool call or final reply repeats, and keep an active goal in `.azflow/goal.json` running through transient retries, budget extensions, and bounded review repairs until it finishes or stalls. See the [Codex upgrade and verification guide](tools/integrations/guides/codex.md).

See [client integration guides](tools/integrations/README.md) for Codex plugin setup, skill folders, manual import, and MCP configuration. Client discovery depends on the client scan scope and may require a restart. The installer verifies local contents separately from actual client discovery and invocation.

Pi installs as a first-class host: `node src/install-skills.ts --tool pi --mode project --project <path>` writes the native `.pi/skills` directory (user scope targets `~/.pi/agent/skills`), and `node src/package-pi.ts` builds a `dist/azskills-pi` Pi package of skills, prompt templates and one extension per plugin (the same guards and pointers the Codex hooks run, adapted to Pi's tool and lifecycle events). Pi loads project resources only after project trust, so approve it once in Pi; the installer never writes `trust.json`, `settings.json`, or `auth.json`. See the [Pi guide](tools/integrations/guides/pi.md).

Third-party Pi packages are not vendored here. The bucket in `bucket/` pins the exact upstream release of each one and hands the install to `pi`, so the trusted version is readable in JSON and the package on disk is the upstream artifact: `node src/bucket.ts list` shows the pins, `install <id>` runs `pi install` with the pinned source, and `update --dry-run` shows what the daily job would move. A package cannot install another one while it loads, so the Pi package ships those manifests and its `azskills` extension compares them with the declarations in `~/.pi/agent/settings.json` and the packages actually installed at session start: when a pin is missing the session opens with one line that names `/azskills-bucket`, and a complete install stays silent. That command opens a terminal panel over the same pins, with a search line, one tab per category, and a checkbox per package: pick the missing ones, press Enter, and the panel runs `pi install` for each pinned spec and reports every result. Already installed packages are greyed out and cannot be checked, and the whole panel is a TUI component, so it costs no tokens and never sends a message to the model. The audit only reads, and the panel only installs; neither edits a settings file by hand. See the [package bucket](docs/pi-bucket.md).

## Use

Ask naturally, for example:

- "Review the architecture of this application." matches the `engineering` plugin.
- "Refine the interface and add its motion." matches the `design` plugin.
- "Turn these findings into an HTML report." matches the `visual-production` plugin.
- "Write the README for this repository." matches the `writing` plugin.

You may name a workflow such as `plugins/architecture/frontend` or a legacy name such as `frontend-architecture`; both resolve to the workflow plugin that owns the contract. Read [routing](skills/routing.md) for outcomes and modes; the [catalog index](skills/SKILL.md) lists every plugin.

## Upgrade and rollback

The installer records installed plugin ids in a schema 4 `.azskills-manifest.json` and migrates older manifests (schemas 1 to 3, including the former single `azskills` directory). It preserves unrelated paths and refuses an unmanaged conflicting plugin directory. An old manual installation without a manifest needs manual reconciliation after reviewing its files. `--skills` remains a legacy alias for `--plugin`.

Backups live outside the scan root, in a sibling `.<skills-root-name>-azskills-backups` directory. Existing in-root AzSkills backups move there during migration so their old manifests cannot be rediscovered. Rollback restores the previous entries, previous manifest bytes, and previous in-root backup location, so it intentionally restores the previous discovery behavior too.

```sh
node src/install-skills.ts --verify --target /path/to/skills
node src/install-skills.ts --rollback --target /path/to/skills --yes
node src/install-skills.ts --uninstall --target /path/to/skills --yes
```

Uninstall backs up and removes managed plugin directories. Rollback restores the immediately preceding operation; an unchanged install preserves the existing rollback point. Backups are retained for recovery and are not automatically purged. A missing or modified rollback snapshot requires manual recovery.

### Independent plugin versions

Each catalog entry in `tools/catalog/plugins.json` carries its own semantic `version`, so a change to one plugin never republishes the others. Bumping `design` does not touch `engineering`, and an upgrade only refreshes the plugins that actually moved. When a stored installation still reports an older version, it is usually one plugin that was never rebuilt rather than the whole catalog.

Bump one plugin, rebuild only that plugin under `dist/azskills-marketplace/plugins/<id>` and `dist/zips/<id>.zip`, then rewrite both marketplace manifests; every other plugin keeps its version, directory, and archive byte for byte:

```sh
node src/bump-plugin.ts <plugin-id> <major|minor|patch|x.y.z> [--dry-run] [--no-verify]
```

`--dry-run` prints the version change without writing, and `--no-verify` skips the isolated `check-marketplace.ts` and `test-package-plugin.ts` re-run. To rebuild every plugin from the current source after a cross-cutting edit, use `node src/package-plugin.ts --refresh` instead; that path republishes the whole catalog and is the one to use when no single plugin owns the change.

## Workflow contracts

These contracts are ordinary Markdown files. Each one is the workflow that its plugin ships, and it retains the domain workflow and output gates.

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
| Visual | [`logo-generator`](skills/modules/logo-generator.md) | mark, character, system | Logos, product marks, character marks, and identity systems. |
| Visual | [`photo-abstract-editorial`](skills/modules/photo-abstract-editorial.md) | treatment, audit | Photograph-preserving abstract editorial diptychs. |
| Production | [`frontend-slides`](skills/modules/frontend-slides.md) | new, convert, enhance, report | Responsive HTML reports, fixed-stage presentations, and rendered QA. |
| Production | [`remotion-production`](skills/modules/remotion-production.md) | video, data, 3d, ui-showcase, motion, av | Deterministic programmatic video and render delivery. |
| Publishing | [`document-writing`](skills/modules/document-writing.md) | readme, readme-rewrite, readme-audit, steam-player, steam-developer, steam-audit | GitHub README architecture, visuals, links, QA, Steam Workshop BBCode pages, and bilingual delivery. |
| Publishing | [`localization`](skills/modules/localization.md) | translate, audit | Game CSV localization with locale completeness and markup safety. |
| Career | [`resume-evidence-workflow`](skills/modules/resume-evidence-workflow.md) | evidence, tailor, review | Career evidence, requirement alignment, and editable resume delivery. |
| Operations | [`tool-integration`](skills/modules/tool-integration.md) | install, configure, troubleshoot, remove | Connect AzSkills to AI clients with verified installation and setup workflows. |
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

## MCP

Register `node src/azskills-mcp.ts` as a stdio server named `azskills`. Call `azskills` with `action: catalog` to list plugins, `entry` for this catalog index, `plugin` plus `id` for one plugin contract, `route` for the routing table, `module` plus `id` (optionally `mode`) for one contract, or `file` plus a path for supporting content. Paths are matched against packaged files; arbitrary filesystem access is unavailable. Resources are `azskills://catalog` and `azskills://plugins/<id>[/<path>]`.

## Contributing and verification

See [module system](skills/SKILL-SYSTEM.md), [design contract](docs/DESIGN.md), [design intelligence](docs/design-intelligence.md), [catalog migration](docs/plugin-catalog-migration.md), and [third-party notices](docs/THIRD_PARTY_NOTICES.md). License: [MIT](LICENSE).

After `npm ci`, `npm run check` runs the type check, validators, and tests. The individual commands are:

```sh
node src/generate-routing.ts --check
node src/validate-skills.ts
node src/validate-catalog.ts
node src/validate-integrations.ts
node src/check-marketplace.ts
node src/test-link-bundle.ts
node src/test-package-plugin.ts
node src/test-mcp-intent-hook.ts
node src/test-install-skills.ts
node src/test-azskills-mcp.ts
node plugins/design-system/tui/preview.ts --check
```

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
