# AzSkills for Pi

Version 7.20.4. This package ships the AzSkills workflow plugins as
Pi skills, one prompt template per workflow plugin, and the matching Pi extensions.

- Skills: engineering, design, visual-assets, visual-production, writing, delivery-loop, godot-3-dev, windhawk-mod-dev, scriptcat-userscript.
- Prompt templates: /engineering, /design, /visual-assets, /visual-production, /writing, /delivery-loop.
- Extensions: engineering, scriptcat-mod-dev, godot-3-dev, delivery-loop, azskills.

## Install

The repository itself is a Pi package: its root package.json carries a pi
manifest pointing at the committed `dist/azskills-pi` build, so installing the
repository URL delivers these skills, prompt templates and extensions without
building anything first:

    pi install https://github.com/CYoJkoY/AzSkills

From a local checkout you can install the same committed build directly, or
rebuild it first with `npm run build:pi` (deterministic; `npm run check` asserts
the committed tree matches the sources):

    node src/package-pi.ts
    pi install ./dist/azskills-pi

Add `-l` to declare the package in `.pi/settings.json` instead of the user
settings. Pi reads that file only after project trust is granted, so start
Pi in the project and approve trust once (`/trust` or `--approve`).

## What the extensions do

The extensions are thin adapters, not a second implementation. Each one turns
the Pi lifecycle event into the event the equivalent Codex hook already reads,
runs that script from the copy under `extensions/`, and translates the answer
back into a Pi result:

- `engineering` — PowerShell 7 guard on shell calls, visual intent pointers, and
  the taste steering recipe.
- `scriptcat-mod-dev` — intent pointer plus the ScriptCat guard on browser and
  MCP calls.
- `godot-3-dev` — the Godot 3.x write guard and its post-write static check.
- `delivery-loop` — the ledger guard, the dead-loop restart, and goal
  continuation.
- `azskills` — `azskills_route` and `azskills_skills` for workflow routing, the
  `/azskills` command, and the session-start bucket audit below.

Extensions run with the full permissions of the Pi process, so install this
package only in a repository you trust. A guard fails open when its script
cannot run, exactly as it does in Codex.

`windhawk-mod-dev` ships as a skill without an extension: it owns no hook.
Add an MCP server by hand with `pi mcp add` when you need one.

## Third-party packages

AzSkills pins nine third-party Pi packages in its bucket. A package cannot
install another one while it loads, so the `azskills` extension reports the gap
instead: at session start it compares the pins it ships against the declarations
in `~/.pi/agent/settings.json` (and a project `.pi/settings.json`) and the
packages installed under `~/.pi/agent`. A pin that is not installed appears once,
with the exact `pi install` command; when all nine are present the audit stays
silent and adds nothing to the session.

    pi install npm:context-mode@2.2.4

## Update and remove

    pi update --extensions
    pi remove ./dist/azskills-pi
    pi remove https://github.com/CYoJkoY/AzSkills
