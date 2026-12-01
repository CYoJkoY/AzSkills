# Pi

[Back to integrations](../README.md)

| Field | Value |
| :--- | :--- |
| Connection | Pi native skills and Pi packages |
| Project target | .pi/skills |
| User target | ~/.pi/agent/skills |
| Automation | managed-copy |
| Detection | target-directory |
| Verification stages | filesystem → trust-gated-discovery → invocation |
| Source | https://pi.dev/docs/latest/packages |

## Install

Install the workflow plugins as Pi-native skills. The project target is `.pi/skills` and the user target is `~/.pi/agent/skills`, the project and personal skill directories Pi documents:

    node src/install-skills.ts --tool pi --mode project --project /path/to/project --plugin engineering,design
    node src/install-skills.ts --tool pi --mode user --plugin engineering

Each selected module plugin becomes its own `<skills-root>/<id>/SKILL.md` with its own reference closure, so Pi advertises each plugin by its own name and description. Pi discovers directories containing `SKILL.md` recursively, so this layout needs no Pi settings entry.

Pi loads project `.pi/skills` only after project trust. On startup it either prompts, or follows a saved decision in `~/.pi/agent/trust.json`, or follows `defaultProjectTrust`. Print, JSON, and RPC runs cannot show the prompt, and under the default `ask` they skip protected project resources, so pass `--approve` for an automated run. This installer writes files only: it never creates, edits, or copies `trust.json`, `settings.json`, or `auth.json`, and it never grants trust for you.

The previous shared-directory target keeps working: `--target /path/to/project/.agents/skills` still installs into the Agent Skills location Pi also reads. Nothing is moved or deleted on upgrade, so install into the native directory and remove the old copy with `--uninstall --target` when you are ready. `--dry-run`, `--yes`, `--verify`, `--rollback`, and `--uninstall` keep the same schema 4 manifest, sibling backups, and rollback snapshot as every other skill folder.

To deliver skills and prompt templates as one Pi package instead, build it and install it. Without `-l`, Pi records the declaration in `~/.pi/agent/settings.json`; `-l` writes `.pi/settings.json`, which Pi reads only after project trust:

    node src/package-pi.ts
    pi install ./dist/azskills-pi
    pi install -l ./dist/azskills-pi

`npm run build:pi` is that build under a script name, and it is deterministic: two builds from the same sources are byte-identical, which `npm run check` asserts. `npm run verify:pi` builds, installs, loads and removes the package inside a throwaway agent directory, so it never touches `~/.pi`.

Pi has no plugin marketplace, so this channel delivers the skills, the prompt templates and the plugin extensions as a Pi package:

- Extension: `pi install ./dist/azskills-pi` installs `extensions/` alongside the skills. Each extension is a thin adapter that calls the same guard core the Codex hooks call, so the PowerShell 7 rule, the ScriptCat rules, the Godot checker, the intent pointers and the delivery-loop guard behave the same in both hosts. Extensions run with the full permissions of the Pi process and can override built-in tools, so install the package only in a repository you trust and read `src/pi-extensions/` before approving it.
- Tools: the package registers `azskills_route`, which maps a request to the workflow that owns it, and `azskills_skills`, which lists the skills the package actually shipped so you can name one exactly. The `/azskills` command answers the same question from the prompt line: bare, it lists the catalogue; with a request, it routes it.
- Skills only: `node src/install-skills.ts --tool pi` copies the skills without any extension, for a setup that wants no hook layer.
- MCP: `serena` and `scriptcat-mod-dev` bundle MCP servers. Add them by hand with `pi mcp add`; the package does not configure MCP or write any MCP file.

The package carries extensions for `engineering`, `delivery-loop`, `serena`, `scriptcat-mod-dev` and `godot-3-dev`. Its skill channel carries a directory per module plugin plus the skills of the standalone plugins, so `serena`, `sctl`, `scriptcat-userscript`, `godot-3-dev` and `windhawk-mod-dev` are skills Pi discovers on its own, not only files an extension points at. The extensions travel with them: `godot-3-dev` gets its write guard, `serena` its code-intelligence pointer, and `scriptcat-mod-dev` both its pointer and its browser guard. `windhawk-mod-dev` owns no hook, so it ships as a skill with no extension. MCP servers stay manual: add them with `pi mcp add`.

## Use

Start Pi in the project, grant project trust once, and make a request covered by an installed skill without naming it: Pi matches on each skill description. Force a skill with `/skill:<id>` when the model does not pick it up, and run a bundled prompt with `/<id>` after the Pi package install. Alias ids such as frontend-architecture stay prompt and issue vocabulary and never install a second entry; when two skills share a name Pi keeps the first one discovered, so install each plugin once per skills root.

## Verify

Start Pi in the project and grant project trust once (/trust or --approve); .pi/skills stays invisible until then. Ask Pi to enumerate skills or force one with /skill:engineering, then run `pi list` to confirm any installed packages.


## Remove

Remove the skill copy with the manifest-based uninstaller so files AzSkills does not own are preserved, and drop any package declaration with `pi remove`:

    node src/install-skills.ts --uninstall --target /path/to/project/.pi/skills
    pi remove ./dist/azskills-pi
