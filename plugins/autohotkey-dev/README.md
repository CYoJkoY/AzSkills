# AutoHotkey Dev

An independent Codex plugin for developing, reviewing, validating, and running
AutoHotkey v1 and v2 scripts from the official AutoHotkey documentation.

The plugin has two optional executable settings: one for v1 and one for v2. A
blank value is valid and means that version is not currently needed. The plugin
never searches the whole system or `PATH` for a missing executable. When a path
is configured, the bundled runner validates and runs only that exact file, and
the hook blocks direct interpreter invocation.

## Contents

- `skills/autohotkey-dev/SKILL.md`: version-pinned authoring, review, porting,
  and runtime workflow.
- `references/autohotkey-v1.md` and `references/autohotkey-v2.md`: compact
  guides linked to the official documentation.
- `scripts/settings.mjs`: native Codex settings storage and MCP tools.
- `scripts/run-script.mjs`: configured-path validation and execution.
- `scripts/runtime-guard.mjs`: direct-interpreter PreToolUse guard.

## License

MIT. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
