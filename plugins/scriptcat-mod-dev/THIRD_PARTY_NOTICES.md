# Third-Party Notices

This plugin packages one ScriptCat skill upstream under GPL-3.0. The full
license text is included at `LICENSES/GPL-3.0.txt`.

## ScriptCat userscript

The `scriptcat-userscript` Skill and references come from
https://github.com/scriptscat/scriptcat/tree/main/skills/scriptcat-userscript,
inspected at commit `28d6b0d2e537a092698982b0a4e5529d2e6f0df5`. AzSkills ships
the Skill documentation and test helpers only. It does not bundle the ScriptCat
browser extension, daemon, or installer. The two test files in
`skills/scriptcat-userscript/scripts/` keep every upstream case but were ported from
vitest to `node:assert` so they run in this repository's `npm test` without the
ScriptCat monorepo or its dependencies.

The hook in `plugins/scriptcat-mod-dev/codex-plugin/hooks/` (`scriptcat-intent.ts`)
is original AzSkills code: a `UserPromptSubmit` pointer that routes userscript
requests to that skill. It does not modify the upstream tool.

ScriptCat is a project of ScriptCat (https://github.com/scriptscat). This plugin
is not affiliated with or endorsed by the upstream project.
