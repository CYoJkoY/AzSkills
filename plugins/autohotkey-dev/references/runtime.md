# Controlled runtime

The plugin stores settings in the current user's `AzSkills/AutoHotkeyDev`
configuration directory. `ahk_1_executable` and `ahk_2_executable` are complete
paths, not names to resolve.

Each version is optional. An empty setting means that version is not currently
needed. Discovery reports it as unconfigured and performs no filesystem,
registry, or `PATH` search. A non-empty setting is checked directly, and an
unavailable path is reported without fallback.

Use the runner for validation:

```text
node "<plugin-root>/scripts/run-script.mjs" --version 1 --script "<file.ahk>" --validate
node "<plugin-root>/scripts/run-script.mjs" --version 2 --script "<file.ahk>" --validate
```

The runner checks `A_AhkVersion` using a small script on standard input. It
then validates without executing the target script: `/ErrorStdOut=UTF-8 /iLib *`
for v1 and `/ErrorStdOut=UTF-8 /Validate` for v2. A nonzero exit reports
load-time diagnostics.
Without `--validate`, it starts that same executable with the script after the
validation pass. It never invokes a launcher or a different major version.

The bundled PreToolUse hook denies recognizable direct interpreter commands,
including commands that name a configured executable under a custom name.
The hook is an agent workflow check, not a general-purpose process sandbox.
