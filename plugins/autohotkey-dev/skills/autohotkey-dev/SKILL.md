---
name: autohotkey-dev
description: Develop, review, validate, and run AutoHotkey v1 and v2 scripts using the official language references and only explicitly configured executables.
---

# AutoHotkey Dev

Turn an AutoHotkey request into a version-pinned script, review, migration, or
validation result. This skill covers both AutoHotkey v1.1.37.02 and v2.0.35 from
the official documentation, but never mixes their syntax in one answer. It owns
language structure, commands and functions, variables, control flow, hotkeys,
hotstrings, directives, includes, script startup, and executable-safe runtime
verification. It does not search for, download, install, or replace an
interpreter.

## Contract

- Use when: a task writes, fixes, reviews, ports, or validates an `.ahk` script, or explicitly names AutoHotkey or AHK.
- Do not use when: the target is a different automation language, a compiled binary without its source script, or a general Windows scripting task.
- Owns: version selection, v1/v2 syntax boundaries, official API references, hotkey and hotstring behavior, `#Include`, `#Requires`, command-line validation, and controlled runtime execution.
- Inputs: target major version, script paths, existing code, errors, and the intended runtime behavior.
- Outputs: pasteable script or focused patch plus a version and validation table.
- Gates: determine the major version first; use only the matching configured executable; treat a blank executable setting as no current need; never search `PATH` or the whole system.

## Version and runtime policy

1. Establish the target from an explicit user requirement, the script's
   `#Requires`, or unambiguous syntax. If the request is ambiguous, ask once.
2. Read the discovery hook's context or `autohotkey_settings_read` before runtime work. The settings are
   `ahk_1_executable` and `ahk_2_executable`; each is an absolute path and may
   be blank independently.
3. A blank setting means the user does not currently need that major version.
   Do static review and report runtime verification as not requested. Do not
   inspect `PATH`, common install directories, the registry, or the whole disk.
4. A non-blank setting is authoritative. Do not substitute another executable,
   an installed launcher, or a different major. Use the controlled runner:

   ```text
   node "<plugin-root>/scripts/run-script.mjs" --version 1 --script "<file.ahk>" --validate
   node "<plugin-root>/scripts/run-script.mjs" --version 2 --script "<file.ahk>" --validate
   ```

   Omit `--validate` only when the user explicitly needs to run the script.
   The runner checks the interpreter's major and validates without running the
   script (`/iLib *` for v1, `/Validate` for v2). The PreToolUse hook denies
   recognizable direct interpreter calls.
5. Put `#Requires AutoHotkey v1` or `#Requires AutoHotkey v2` at the top of a
   main script. This removes launcher ambiguity and makes a version mismatch
   fail early. Never download or install AutoHotkey, an SDK, or a toolchain.

## Modes

| Mode | Use when | Workflow | Output |
| :--- | :--- | :--- | :--- |
| `script` | New or changed code | Pin the major, select the official syntax, write the smallest patch, validate | Script and version audit |
| `review` | Existing code needs a defect pass | Detect mixed syntax, version hazards, lifecycle issues, and missing error handling | Ranked findings with exact fixes |
| `port` | v1 and v2 must be migrated | Build a symbol and syntax mapping, rewrite deliberately, validate against the destination executable | Ported script and mapping table |
| `runtime` | A script must be checked or run | Confirm the configured path, validate, then optionally run through the runner | Command, exit status, and limitations |

## AutoHotkey v1 discipline

- v1 has two syntax families: legacy commands and expressions. Keep the
  distinction visible instead of pretending every command is a function.
- Legacy commands use comma-separated parameters and unquoted text, such as
  `MsgBox, The time is %A_Hour%`. A literal comma in text generally needs the
  escape character `` `, ``; `%name%` expands variables in unquoted text.
- A forced expression starts with `% ` in a command parameter. Assign values
  with `:=` in new code; legacy `=` assignment stores literal text.
- Prefer `if (expression)` over legacy `If Var = Value`, `IfExist`, and the
  other legacy forms. Prefer functions such as `StrReplace`, `StrSplit`,
  `FileExist`, and `WinExist` where the v1 reference provides them.
- User functions support `ByRef`, optional parameters, local variables, and
  `return`; a function name must touch its opening parenthesis.
- The auto-execute section stops at `Return`, `Exit`, the first hotkey or
  hotstring label, or end of file. Labels and `Gosub` remain available, but
  functions are the safer unit for reusable behavior.
- v1 hotkeys use double-colon labels, `#If` controls context, and a one-line
  body can use command or expression syntax. Do not silently emit v2-only
  braces or `#HotIf` in v1 code.

## AutoHotkey v2 discipline

- v2 uses expressions and function calls; legacy command syntax was removed.
  Use `MsgBox "text"`, `Run "program"`, and `FileAppend text, file` rather
  than comma-command forms.
- Assign with `:=`, use quoted strings, and remember that function or method
  names must touch `(`. Implicit concatenation requires spaces; explicit `.`
  concatenation also needs the documented spacing.
- Functions are local by default. Use `global`, `static`, closures, `&` for
  ByRef, and literal defaults deliberately. `unset` can omit an optional
  parameter, and `?` can pass a value only when it is set.
- Use structured control flow, `try/catch/finally`, `throw`, arrays, maps,
  objects, and `for` enumeration. Keep labels and `Goto` exceptional.
- v2 hotkeys and hotstrings are declarations processed before auto-execute.
  Use `#HotIf` for context, `#UseHook` when hook behavior is required, and
  braces or a named function for non-trivial bodies.
- v2 defaults to UTF-8 when a script has no BOM. Use `#Include` for reusable
  source and `#Requires AutoHotkey v2.0` in the main file.

## Shared workflow

1. Read the relevant reference: [v1](../../references/autohotkey-v1.md) or
   [v2](../../references/autohotkey-v2.md), then consult the linked official
   page for any symbol whose behavior matters.
2. Inspect the complete script, its includes, and any files it reads or
   writes. Do not infer behavior from a fragment when startup order matters.
3. Keep hotkeys, hotstrings, directives, and includes at top-level. They are
   loaded before normal control flow and cannot be conditionally declared.
4. Check user input, window targeting, process lifetime, file paths, and
   privileges. Avoid unquoted shell strings and do not use broad destructive
   commands from a hotkey.
5. Validate every coherent change with the matching configured executable via
   `run-script.mjs --validate`. If its setting is blank or unavailable, run a
   static review and state exactly what runtime evidence is missing.

## Output contract

```text
Version and evidence:
  major | evidence | official reference
Scripts or diffs:
Syntax audit:
  construct | v1 or v2 rule | result
Runtime evidence:
  configured executable | validation command | exit code | result
Unverified items:
```

For `review`, lead with the ranked findings and exact file locations. For
`port`, include a mapping row for every command, directive, built-in, and
hotkey form that changed. Never call runtime verification successful when the
matching setting is blank or when a different executable was used.

## References

- [AutoHotkey v1 reference](../../references/autohotkey-v1.md)
- [AutoHotkey v2 reference](../../references/autohotkey-v2.md)
- [Executable and validation runner](../../references/runtime.md)
- [Official AutoHotkey documentation](https://www.autohotkey.com/docs/)
