---
name: azskills
description: AzSkills is a catalog of independent Codex plugins for engineering architecture and code style, Julia scientific packages, Godot 3.x and 4.x, Windhawk mods, design systems and UI motion, visual assets, slides and video, documents, resumes, client setup, browser automation, and ScriptCat userscripts. Install only the plugins a task needs; each one routes on its own.
version: 7.20.5
---

# AzSkills

AzSkills is a catalog of independent Codex plugins. Each plugin is a complete
installation unit: its own `.codex-plugin/plugin.json`, its own skill entry, its
own reference closure, and its own narrow trigger description. Nothing is loaded
through a shared dispatcher.

Plugins are grouped by the job a request asks for, not by the folder a contract
happens to live in. Each group stays small enough to answer one kind of request,
so grouping never hides a capability behind an unrelated name.

## Plugins

| Plugin | Workflows | Outcome |
| :--- | :--- | :--- |
| `engineering` | architecture, az-clean-code, delivery-loop, tool-integration, taste | Runtime, frontend stack, persistence, process boundaries, explicit code, code style, unattended issue-to-merge delivery, AI client setup, and judgment and collaboration behavior. |
| `design` | design-system, ui-design, style-presets | Design systems, interface hierarchy, states, responsive behavior, motion, visual QA, and named presets. |
| `visual-assets` | logo-generator, photo-abstract-editorial, scientific-figures | Logos, editorial image treatments, and verified scientific or medical figures. |
| `visual-production` | frontend-slides, remotion-production | Presentation/video quality umbrella, HTML decks, Remotion video, and handoff to `raea-visual`. |
| `writing` | document-writing, localization, resume-evidence-workflow | GitHub READMEs, Steam Workshop pages, Brotato Wiki MediaWiki pages, game CSV localization, and evidence-backed resumes. |
| `academic-writing` | academic-writing | Academic papers: argument and gap planning, literature positioning, reference and number verification, results reporting, reviewer-style critique, rebuttal, and prose polish. |
| `scriptcat-mod-dev` | scriptcat-userscript | Author, review, test, and debug ScriptCat userscripts for page, background, and scheduled scripts. |
| `godot-dev` | godot-3-dev, godot-4-dev | Godot 3.x and 4.x GDScript: four-section 3.x layout, virtual-call and super discipline, typed code, annotations, await, Callables, the 3.6 and 4.8 API surfaces, and porting in both directions. |
| `windhawk-mod-dev` | windhawk-mod-dev | Windhawk C++ mods: metadata and settings blocks, `Wh_` APIs, function hooks, process lifetime, and porting. |
| `julia-dev` | julia-dev | Julia packages and research simulations: package structure, type stability, benchmarks, and reproducible environments. |
| `zig-dev` | zig-dev | Zig 0.17.1: official documentation, allocator ownership, explicit I/O, comptime, C boundaries, builds, migration, and tests. |
| `raea-visual` | raea-visual | RAEA video, frame-pure compositions, GPU 3D, footage, sound, and render checks under `visual-production`. |
| `sound` | sound | Sound effects timed to motion, Freesound sourcing with license filtering, voice design and cloning, narration, ASR timestamps, and audio mastering under `visual-production`. |
| `ppt` | ppt | Evidence-grounded editable PPTX, paper talks, defenses, native-template edits, print posters, notes, and final-file render QA under `visual-production`. |

Every workflow plugin ships one router skill that lists its member contracts, so
selecting the plugin exposes each contract inside it.

`scriptcat-mod-dev`, `julia-dev`, `zig-dev`, `godot-dev`, and `windhawk-mod-dev`
are standalone plugins affiliated with `engineering`. Each bundles its own icon,
skill entries, and references and installs from the marketplace; a skills root
cannot carry their CLI or hook configuration. `scriptcat-mod-dev` ships
`scriptcat-userscript`, and `julia-dev` ships a package scaffold and audit.

Install `raea-visual` alongside `visual-production` for RAEA work. The umbrella
owns story, quality, and delivery; the affiliate owns engine mechanics and
returns renders and check evidence. The RAEA CLI is installed separately.

Install `ppt` alongside `visual-production` for editable PowerPoint and print
posters (source ledgers, page briefs, native/template production, final-file
checks), and `sound` for audio (cue sheet, voice and transcript manifests,
attribution, and the measured mix).

`engineering` ships one dispatcher process per hook event: GPT with Taste
steering on `SessionStart`, `UserPromptSubmit`, and `SubagentStart`; the delivery
guard on `PreToolUse`; and a `PreToolUse` guard that keeps Windows terminal work
on PowerShell 7 by denying other shells.

`scriptcat-mod-dev` ships a `UserPromptSubmit` pointer to its userscript skill.

The same dispatcher carries the delivery-loop guard: a `PreToolUse` step that
permits reviewer sub-agents only inside an `azflow review-open` window and
auto-approves repeated reads, tests, and a goal's own `--allow` patterns, plus a
`Stop` step that restarts a dead loop, continues an active goal, and repairs a
stalled run within bounds.

`design`, `visual-assets`, and `visual-production` ship a `UserPromptSubmit`
hook that matches a visual request, in English or Chinese, against their own
keywords and injects a pointer to the router skill. The hook guarantees the
pointer is visible, not that the model follows it.

`tools/catalog/plugins.json` is the distribution registry; `skills.json` stays the
canonical module and alias source. A module plugin ships the workflow of the
linked contract; the contract is not an alternative entry point.

## Install

- Marketplace: `codex plugin marketplace add https://github.com/CYoJkoY/AzSkills.git`,
  then install only the plugins a task needs.
- Local build: `node src/package-plugin.ts --output <dir>`, then add
  `<dir>/azskills-marketplace`.

Installing a plugin never grants permission to publish, deploy, merge, send
messages, or change client settings. See the [README](../README.md).

## Examples

- "Review this app's architecture and tighten the code style" matches `engineering`.
- "Refine this interface and add its motion" matches `design`.
- "Write the README for this repository" matches `writing`.
- "Set this up in Codex" matches `engineering`.
- "Use frontend-architecture" is a legacy alias for `engineering/architecture/frontend`.

## References

- [Routing table](routing.md)
- [Shared rules](shared-rules.md)
- [Skill system](SKILL-SYSTEM.md)
