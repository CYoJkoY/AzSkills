# AzSkills for Pi

Version 7.20.4. This package ships the AzSkills workflow plugins as
Pi skills, one prompt template per workflow plugin, and the matching Pi extensions.

- Skills: engineering, design, visual-assets, visual-production, writing, delivery-loop, godot-3-dev, windhawk-mod-dev, scriptcat-userscript.
- Prompt templates: /engineering, /design, /visual-assets, /visual-production, /writing, /delivery-loop.
- Extensions: engineering, scriptcat-mod-dev, godot-3-dev, delivery-loop, azskills, azskills-bucket.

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
- `azskills` — `azskills_route` for workflow routing, `azskills_skills` for the
  shipped skill list, `azskills_apply` to load the workflow that fits a task, and
  the `/azskills` command.
- `azskills-bucket` — the `/azskills-bucket` panel that installs the pinned
  third-party packages below.

Extensions run with the full permissions of the Pi process, so install this
package only in a repository you trust. A guard fails open when its script
cannot run, exactly as it does in Codex.

`windhawk-mod-dev` ships as a skill without an extension: it owns no hook.
Add an MCP server by hand with `pi mcp add` when you need one.

## Third-party packages

AzSkills pins nine third-party Pi packages in its bucket. A package cannot
install another one while it loads, so the pins travel with this package and
`/azskills-bucket` installs them: it opens a terminal panel with a search line,
one tab per category, and a checkbox per package, then runs `pi install` for each
pinned spec and reports every result. Already installed packages are greyed out
and cannot be checked. The panel is a TUI component, so it costs no tokens and
never sends a message to the model.

At session start the `azskills` extension counts what is missing and says so in
one line that names the command; when all nine are present it stays silent and
adds nothing to the session.

    /azskills-bucket

## Update and remove

    pi update --extensions
    pi remove ./dist/azskills-pi
    pi remove https://github.com/CYoJkoY/AzSkills
