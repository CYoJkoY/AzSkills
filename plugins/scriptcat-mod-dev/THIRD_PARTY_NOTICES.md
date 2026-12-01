# Third-Party Notices

This plugin packages two ScriptCat skill upstreams under GPL-3.0. The full
license text is included at `LICENSES/GPL-3.0.txt`.

## sctl

The `sctl` Skill documentation and command reference text come from
https://github.com/scriptscat/sctl, inspected at commit `832530a`. AzSkills
ships the Skill prose and reference guides only. It does not bundle the `sctl`
binary, the sctl Browser or ScriptCat extensions, or any upstream source code.
The hooks in `plugins/codex-plugin/hooks/` are original AzSkills code that enforces the
upstream safety guidance; they do not modify the upstream tool.

The MCP manifest at `.codex-plugin/mcp.json` and the tool reference at
`skills/sctl/references/mcp.md` are original AzSkills configuration and prose
for the upstream `sctl mcp` command documented in
https://github.com/scriptscat/sctl/blob/main/docs/mcp.md. No MCP server code is
vendored: the plugin launches the user's own `sctl` binary.

## ScriptCat userscript

The `scriptcat-userscript` Skill, references, and development-loop test helpers
come from https://github.com/scriptscat/scriptcat/tree/main/skills/scriptcat-userscript,
inspected at commit `28d6b0d2e537a092698982b0a4e5529d2e6f0df5`. AzSkills ships
the Skill documentation and test helpers only. It does not bundle the ScriptCat
browser extension, daemon, or installer. The two test files in
`skills/scriptcat-userscript/scripts/` keep every upstream case but were ported from
vitest to `node:assert` so they run in this repository's `npm test` without the
ScriptCat monorepo or its dependencies.

`sctl` and ScriptCat are projects of ScriptCat (https://github.com/scriptscat).
This plugin is not affiliated with or endorsed by either upstream project.
