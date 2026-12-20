# Codex

AzSkills is a Codex plugin catalog. Every plugin targets the Codex plugin
marketplace and ships its own `.codex-plugin/plugin.json`, skill entry, and
reference closure.

| Field | Value |
| :--- | :--- |
| Connection | Codex plugin marketplace |
| Project target | Codex plugin marketplace |
| User target | Codex plugin marketplace |
| Automation | manual-import |
| Detection | manual |
| Verification stages | package-build → plugin-install-and-hook-trust → session-context |
| Source | https://developers.openai.com/plugins/build/plugins |

## Install

Build the catalog marketplace from the AzSkills checkout, then add it to Codex:

```sh
node src/package-plugin.ts --output /path/to/fresh/exports
codex plugin marketplace add /path/to/fresh/exports/azskills-marketplace
```

The repository root publishes the built catalog, so the Git source can be added
directly without building first:

```sh
codex plugin marketplace add https://github.com/CYoJkoY/AzSkills.git
```

The marketplace lists independent plugins, each with its own skill entry and
reference closure:

- Workflow plugins: `engineering`, `design`, `visual-assets`,
  `visual-production`, `writing`.
- Standalone plugins: `autohotkey-dev`, `godot-dev`, `windhawk-mod-dev`,
  `winc-dev`, `scriptcat-mod-dev`, `julia-dev`, `zig-dev`, `raea-visual`,
  `brotato-wiki`, `academic-writing`, `sound`, `ppt`.
  These carry focused skills and references, with tooling or hooks where needed,
  and install through the marketplace.

For RAEA video work, install both `visual-production` and its `raea-visual`
affiliate. The former governs the brief, story, quality, and delivery across
presentation/video engines; the latter implements the work in RAEA and returns
renders and check evidence. The plugins do not install the RAEA CLI; `raea-visual`
calls the installed executable directly from its bundled Codex hooks and skill.

Brotato Wiki editing is a document-writing branch inside `writing`, with
transport split into the `brotato-wiki` affiliate. Install `writing` for
MediaWiki drafts, translations, and audits; add `brotato-wiki` for direct API
CLI reads, previews, and revision-safe saves.

`godot-dev` 2.5.0 advertises `openai/settings` in the MCP `initialize`
result. Its plugin settings page stores independent Godot 3.x and 4.x
executable paths in the current user's AzSkills settings directory; the matching
skill delegates every project runtime/editor command to `scripts/project-runtime.mjs`.
The runner detects `project.godot`, binds execution to the project root, selects
only the matching configured major, and validates the executable's reported
version. A blank generation setting means that generation is not currently
needed; the plugin never searches `PATH` or the system for an executable.
A PreToolUse hook blocks direct engine invocation;
there is no cross-major fallback. Godot 3 projects with `.uid` metadata are
blocked before runtime launch. Godot is not downloaded or installed for a task;
if no suitable local executable is available, static checks continue and
runtime verification is reported as unavailable.

Install **AutoHotkey Dev** (`autohotkey-dev`) from the AzSkills marketplace.
In its plugin settings, optionally enter the absolute `.exe` path for v1,
v2, or both. The session and prompt hooks report the configured paths; blanks
stay unconfigured. The shell guard routes recognizable direct interpreter
calls to the plugin's runner, which verifies the major before loading a script.
See the plugin's own `references/runtime.md` for executable configuration.

`brotato-wiki` 2.5.2 advertises `openai/settings` in the MCP `initialize`
result so compatible Codex clients render native controls on its plugin
details page. It deliberately does not implement `server/discover`: the
Desktop client negotiates that method first, and a response the client cannot
parse aborts the handshake, while a `Method not found` error makes it fall back
to `initialize` cleanly. Default search quantity,
API timeout, read attempts, and login-page lifetime persist locally and are
shared with the CLI. Local Desktop also displays login/configuration, connection
check, and logout actions. If the client does not show these controls, invoke
`wiki_login` for the browser configuration page; it saves the same preferences.
After updating the plugin, reconnect its MCP server to discover the new tools
and settings capability.

The `engineering` plugin also carries the delivery-loop hooks: a dead-loop
restart, a goal-run continuation, and a short-lived review window that admits
reviewer sub-agents so an independent model scores the work instead of the
session scoring itself.

Install the plugins the project needs. Each plugin is matched on its own
description, so a capability no longer depends on one shared dispatcher entry.
Hooks ship with:

- `engineering`: one dispatcher process per event that runs GPT with Taste
  steering on session start, request, subagents, and agent results, the
  delivery-state guard that admits reviewer sub-agents only inside an open
  review window and continues an active goal, plus a `PreToolUse` guard that
  keeps Windows terminal work on PowerShell 7.
  It also enforces [GitHub CLI routing and contributor checks](../plugins/engineering/references/github-policy.md)
  before tool use, including file-backed publication metadata.
- `design`, `visual-assets`, `visual-production`: a `UserPromptSubmit` pointer
  to their router skill when an English or Chinese prompt looks visual.

`godot-dev` probes configured 3.x and 4.x executables on `SessionStart` and `UserPromptSubmit`, then injects their paths and detected versions. A blank setting means no current need and never triggers a system-wide search. Its `PreToolUse` guard blocks direct engine execution;
`autohotkey-dev` applies the same optional-setting rule to AutoHotkey v1/v2 and blocks direct interpreter execution;
`scriptcat-mod-dev` has no Codex hook and its skill carries the workflow steps.
`raea-visual` bundles the
upstream `raea hook codex` CLI for pending-note delivery at session/prompt
boundaries and the RAEA brief goal gate at turn end; it does not install or
modify user-level Codex configuration.

### Specialist hook decisions

| Plugin | Decision | Reason |
| :--- | :--- | :--- |
| `godot-dev` | Plugin-bundled `PreToolUse` guard blocks direct Godot executables | Runtime/editor commands use a project-aware runner that binds `project.godot` major, executable major, and project root; the separate 3.x and 4.x deterministic checkers remain skill-driven. |
| `windhawk-mod-dev` | No AzSkills Codex hook | Its skill already targets Windhawk work; mod correctness depends on the target process, ABI, and runtime lifecycle, which a prompt or write hook cannot prove. Windhawk's in-mod function hooks remain part of the skill. |
| `autohotkey-dev` | Plugin-bundled `PreToolUse` guard blocks direct AutoHotkey interpreters | Scripts run only through the controlled runner with the configured v1 or v2 executable. Blank settings mean no current need and never trigger executable discovery, so the hook keeps the agent from silently substituting another interpreter. |
| `winc-dev` | No AzSkills Codex hook | The skill covers manifest authoring, the `winc plugin` CLI, install routes, and registry publication. Winc's own `winc plugin check` is the authoritative validator, and it needs the Winc executable plus a complete plugin directory, so the agent runs it explicitly instead. |
| `scriptcat-mod-dev` | No AzSkills Codex hook | The skill is discovered from `.user.js` files, userscript metadata, GM/CAT APIs, and Chinese terms; the pointer hook added no routing the agent lacked. The agent runs the checker explicitly instead. |
| `raea-visual` | Plugin-bundled `SessionStart`, `UserPromptSubmit`, and `Stop` hooks invoke `raea hook codex`; no MCP server | The hooks use the installed RAEA CLI for its native inbox and brief-goal behavior. The Mac-only `PreToolUse` media redirect is not useful on this Windows host, and RAEA checks should not run on every tool call. The direct CLI removes the former MCP handshake failure mode. `visual-production` owns shared video routing and acceptance. |
| `julia-dev` | No AzSkills Codex hook | The doctor audits a complete Julia project; running it on every edit would inspect transient trees and still could not verify type stability or measured performance. |
| `brotato-wiki` | No AzSkills Codex hook | The skill owns a read-only-by-default MediaWiki API CLI; publication is an explicit, user-approved action, so a prompt or write hook would add an unrequested network or save path. The agent runs the CLI explicitly. |

Add a hook when a narrow Codex event can run reliable deterministic work that
would otherwise be missed. Keep project-wide checks in the task workflow when
they need a complete project or runtime evidence.

Review and trust the hooks when prompted. Hooks require Node.js 22.18 or newer
on PATH (23.6+ on Node 23) and support installation paths containing spaces.

## Upgrade

Refresh the Git snapshot with:

```sh
codex plugin marketplace upgrade azskills
```

Then confirm each installed plugin reports its own catalog version from
`tools/catalog/plugins.json` (`engineering@7.20.10`, `godot-dev@2.5.0`, `autohotkey-dev@0.1.0`,
`windhawk-mod-dev@0.1.3`, `winc-dev@0.1.0`, `design@7.15.2`, `visual-assets@7.15.2`,
`visual-production@7.15.2`, `raea-visual@0.3.0`, `writing@7.18.0`,
`brotato-wiki@2.5.2`, `scriptcat-mod-dev@0.4.0`, `julia-dev@1.0.1`).

If a cached installation keeps an older version of one plugin while others
move, bump that plugin with
`node src/bump-plugin.ts <plugin-id> <major|minor|patch|x.y.z>` to rebuild it
alone, or reinstall the selected plugins after a cross-cutting refresh.
Changing the checkout alone does not replace a cached installation.

Hook trust is keyed to the handler hash, so an upgrade that changes a hook
manifest or a bundled script marks those hooks for review again. Open the hook
list (or `/hooks` in the CLI) to review and trust the handlers, then start a
new session.

## Use

Start a new Codex session and make a request covered by an installed plugin
without naming it. The matching plugin is selected by its own description; no
shared routing hook is involved.

## Verify

Confirm the marketplace lists every catalog plugin, install the ones the
project needs, and refresh the Git snapshot with
`codex plugin marketplace upgrade azskills` after a release. Check that each
plugin reports the current release version, then review and trust hooks for
`engineering` and the visual plugins. Confirm a new session
selects an installed plugin by description without naming it, and that a
delivery-loop review delegates scoring to an independent reviewer instead of
scoring itself.

## Remove

Uninstall the plugins you no longer need in Codex, then remove the marketplace
with `codex plugin marketplace remove azskills` when it is no longer used.

Godot Dev runs a SessionStart and UserPromptSubmit discovery hook that probes only configured local executables with --version and supplies its path and detected major to the session. Blank settings are reported as unconfigured and never cause a PATH or system-wide search. Discovery does not launch a project; runtime execution still uses the project-version-locked runner.
