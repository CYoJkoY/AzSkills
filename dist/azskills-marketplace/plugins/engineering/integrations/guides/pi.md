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

    node scripts/install-skills.ts --tool pi --mode project --project /path/to/project --plugin engineering,design
    node scripts/install-skills.ts --tool pi --mode user --plugin engineering

Each selected module plugin becomes its own `<skills-root>/<id>/SKILL.md` with its own reference closure, so Pi advertises each plugin by its own name and description. Pi discovers directories containing `SKILL.md` recursively, so this layout needs no Pi settings entry.

Pi loads project `.pi/skills` only after project trust. On startup it either prompts, or follows a saved decision in `~/.pi/agent/trust.json`, or follows `defaultProjectTrust`. Print, JSON, and RPC runs cannot show the prompt, and under the default `ask` they skip protected project resources, so pass `--approve` for an automated run. This installer writes files only: it never creates, edits, or copies `trust.json`, `settings.json`, or `auth.json`, and it never grants trust for you.

The previous shared-directory target keeps working: `--target /path/to/project/.agents/skills` still installs into the Agent Skills location Pi also reads. Nothing is moved or deleted on upgrade, so install into the native directory and remove the old copy with `--uninstall --target` when you are ready. `--dry-run`, `--yes`, `--verify`, `--rollback`, and `--uninstall` keep the same schema 4 manifest, sibling backups, and rollback snapshot as every other skill folder.

To deliver skills and prompt templates as one Pi package instead, build it and install it. Without `-l`, Pi records the declaration in `~/.pi/agent/settings.json`; `-l` writes `.pi/settings.json`, which Pi reads only after project trust:

    node scripts/package-pi.ts
    pi install ./dist/azskills-pi
    pi install -l ./dist/azskills-pi

Pi has no plugin marketplace and no per-field equivalent of the Codex hooks, so this channel delivers skills and prompt templates only:

- Extension: Pi loads `.ts` extensions with the full permissions of the Pi process and they can override built-in tools, so this repository ships none and registers nothing automatically. Review any extension source before installing it.
- Hooks: the PowerShell 7 guard, the ScriptCat guard, the Godot write guard, the visual and Serena intent pointers, and the delivery-loop state guard, dead-loop restart, and goal continuation have no Pi equivalent. In Pi, name the skill or use `/skill:<id>` instead of relying on a prompt pointer, and keep loop-guarded work in Codex or Claude Code.
- MCP: `serena` and `scriptcat-mod-dev` bundle MCP servers. Add them by hand with `pi mcp add`; the package does not configure MCP or write any MCP file.

That leaves the four standalone plugins unsupported on Pi: they ship hooks or MCP servers that a skills root or skills-only package cannot carry.

## Use

Start Pi in the project, grant project trust once, and make a request covered by an installed skill without naming it: Pi matches on each skill description. Force a skill with `/skill:<id>` when the model does not pick it up, and run a bundled prompt with `/<id>` after the Pi package install. Alias ids such as frontend-architecture stay prompt and issue vocabulary and never install a second entry; when two skills share a name Pi keeps the first one discovered, so install each plugin once per skills root.

## Verify

Start Pi in the project and grant project trust once (/trust or --approve); .pi/skills stays invisible until then. Ask Pi to enumerate skills or force one with /skill:engineering, then run `pi list` to confirm any installed packages.


## Remove

Remove the skill copy with the manifest-based uninstaller so files AzSkills does not own are preserved, and drop any package declaration with `pi remove`:

    node scripts/install-skills.ts --uninstall --target /path/to/project/.pi/skills
    pi remove ./dist/azskills-pi
