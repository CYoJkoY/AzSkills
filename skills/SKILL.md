---
name: azskills
description: AzSkills is a catalog of independent Codex plugins for engineering architecture and code style, Julia scientific packages, Godot 3.x, Windhawk mods, design systems and UI motion, visual assets, slides and video, documents, resumes, client setup, browser automation, and ScriptCat userscripts. Install only the plugins a task needs; each one routes on its own.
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
| `engineering` | architecture, az-clean-code, tool-integration, taste | Runtime, frontend stack, persistence, process boundaries, explicit code, code style, AI client setup, and judgment and collaboration behavior. |
| `design` | design-system, ui-design, style-presets | Design systems, interface hierarchy, states, responsive behavior, motion, visual QA, and named presets. |
| `visual-assets` | logo-generator, photo-abstract-editorial, scientific-figures | Logos, editorial image treatments, and verified scientific or medical figures. |
| `visual-production` | frontend-slides, remotion-production | Presentation/video quality umbrella, HTML decks, Remotion video, and handoff to `raea-visual`. |
| `writing` | document-writing, localization, resume-evidence-workflow | GitHub READMEs, Steam Workshop pages, game CSV localization, and evidence-backed resumes. |
| `delivery-loop` | delivery-loop | Unattended issue-to-merge delivery with touch-scope leases, worktree isolation, enforced commit and PR standards, independent Elephant-Goldfish review, and gated auto-merge. |
| `scriptcat-mod-dev` | scriptcat-userscript | Author, review, test, and debug ScriptCat userscripts for page, background, and scheduled scripts. |
| `godot-3-dev` | godot-3-dev | Godot 3.x GDScript, four-section script layout, virtual-call safety, the 3.6 API surface, and down-porting, with a write guard. |
| `windhawk-mod-dev` | windhawk-mod-dev | Windhawk C++ mods: metadata and settings blocks, `Wh_` APIs, function hooks, process lifetime, and porting. |
| `julia-dev` | julia-dev | Julia packages and research simulations: package structure, type stability, benchmarks, and reproducible environments. |
| `raea-visual` | raea-visual | RAEA video, frame-pure compositions, GPU 3D, footage, sound, and render checks under `visual-production`. |
| `brotato-wiki` | brotato-wiki | Self-contained, source-backed MediaWiki drafts and focused Brotato Wiki edits; affiliated with `writing`, whose installation is optional. |

Every workflow plugin ships one router skill that lists its member contracts, so
selecting the plugin exposes each contract inside it.

`scriptcat-mod-dev`, `julia-dev`, `godot-3-dev`, and `windhawk-mod-dev` are standalone
plugins affiliated with `engineering`. Each bundles its own icon, skill entries,
and references and installs from the Codex plugin marketplace; a skills root
cannot carry their CLI or hook configuration. `scriptcat-mod-dev` ships
`scriptcat-userscript` for ScriptCat userscripts, and `julia-dev` ships a
package scaffold and performance audit alongside its references.

Install `raea-visual` alongside `visual-production` for RAEA work. The umbrella
owns story, quality, and delivery; the affiliate owns engine mechanics and
returns renders and check evidence. The RAEA CLI is installed separately.

`engineering` also ships the GPT with Taste hooks: `SessionStart`,
`UserPromptSubmit`, and `SubagentStart` steer each turn, and a `PreToolUse`
guard keeps Windows terminal work on PowerShell 7 by denying other shells.

`godot-3-dev` ships its own `PreToolUse`/`PostToolUse` write guard and verifier,
and `scriptcat-mod-dev` ships one `UserPromptSubmit` pointer to its userscript
skill.

`delivery-loop` also carries the delivery guard: a PreToolUse hook that permits
reviewer sub-agents only inside an `azflow review-open` window and auto-approves
repeated reads, tests, and a goal's own `--allow` patterns, and a Stop hook that
restarts a turn stuck in a dead loop, continues an active goal, and repairs a
stalled run within bounds, so independent review and loop control install with
the workflow that runs the longest turns.

`design`, `visual-assets`, and `visual-production` ship a `UserPromptSubmit`
hook that matches a visual request, in English or Chinese, against their own
keywords and injects a pointer to the plugin's router skill. The hook guarantees the pointer is
visible; it does not guarantee the model follows it.

`tools/catalog/plugins.json` is the distribution registry; `skills.json` stays the
canonical module and alias source. A module plugin ships the workflow of the
linked contract; the contract is not an alternative entry point.

## Install

- Marketplace: `codex plugin marketplace add https://github.com/CYoJkoY/AzSkills.git`,
  then install only the plugins a task needs.
- Local build: `node src/package-plugin.ts --output <dir>`, then add
  `<dir>/azskills-marketplace`.
- Local build: `node src/package-plugin.ts --output <dir>`, then add
  `<dir>/azskills-marketplace` with the Codex plugin marketplace.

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
