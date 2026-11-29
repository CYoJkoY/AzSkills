---
name: windhawk-mod-dev
description: Author, review, and port Windhawk C++ mods with a valid metadata block, typed settings, safe function hooks, and correct process lifetime and re-entrancy.
version: 1.0.0
status: module
family: architecture
modes: [author, port, review]
---

# Windhawk Mod Dev

Turn a Windhawk request into one self-contained C++ mod file, a ranked review of an
existing mod, or a port to the current Windhawk API. A Windhawk mod is a single
C++ translation unit compiled to a DLL and loaded by the Windhawk engine into every
targeted process. This module owns the mod metadata block, the settings block, the
`Wh_` API surface, function-hook registration, the callback lifetime, and the
safe-point discipline that keeps a hook from crashing its host. It does not design
userscripts, write store pages, or replace the upstream Windhawk wiki.

Shared rules R01-R12 apply. Read [SKILL-SYSTEM.md](../../SKILL-SYSTEM.md).

## Contract

- Use when: a task writes, reviews, ports, or debugs a Windhawk mod, or the request names Windhawk, `Wh_ModInit`, `Wh_SetFunctionHook`, or a `// ==WindhawkMod==` block.
- Do not use when: the work is a browser userscript, a native reverse-engineering task outside Windhawk, or generic C++ that never loads under the Windhawk engine.
- Owns: the metadata and settings blocks, `Wh_` API selection, hook registration and trampoline discipline, callback lifetime, re-entrancy and thread safety, and architecture-aware symbol resolution.
- Inputs: target executables and architectures, the behavior to change, existing mod source, editor log output, and the upstream Windhawk wiki.
- Outputs: a pasteable single-file mod plus a verification table naming every metadata key, every setting read, every hooked function, and every callback implemented.
- Compose with: `az-clean-code` when the mod logic must also meet C1-C7; `architecture` when process boundaries or symbol ownership are in scope.
- Gates: the metadata block is well-formed with a valid id and an increased version; every setting is declared before it is read; every hook is set in `Wh_ModInit` and its original is called through the trampoline; no hook survives past `Wh_ModBeforeUninit`; the code compiles with the documented `@compilerOptions`.

## Modes

| Mode | Use when | Workflow | Output |
| :--- | :--- | :--- | :--- |
| `author` | A new mod must change a target process | Declare metadata, declare settings, implement `Wh_ModInit`, hook at a safe point, verify | Mod file and verification table |
| `review` | An existing mod needs a defect pass | Parse metadata and settings, trace each hook, audit lifetime and re-entrancy, rank by crash risk | Findings with exact lines and patches |
| `port` | Older mod code must run on the current Windhawk | Map each deprecated call to its current form, rewrite, re-verify | Ported mod and mapping table |

## Workflow

1. Read the request and pick a mode: a new behavior is `author`, an existing mod defect is `review`, and older code that must run on the current engine is `port`.
2. Collect the target executables, architectures, the behavior to change, and any existing source or editor log; a mod with no known target stays in `review` until one is named.
3. Fix the contract before writing code: declare the metadata block, then the settings block, then the `Wh_ModInit` setup, then the hook and lifetime plan.
4. Implement or trace the mod against the sections below, resolving every `Wh_` call and hook against the current API rather than invented names.
5. Verify against the quality gates, then emit the output contract with a row per metadata key, setting read, hooked function, and implemented callback.

## Metadata and settings

Every mod begins with the metadata block; the engine refuses a malformed one and a
publish refuses a stale version.

```cpp
// ==WindhawkMod==
// @id              new-mod
// @name            Your Mod
// @description     One sentence on what it changes
// @version         0.1
// @author          You
// @include         notepad.exe
// @architecture    x86-64
// @compilerOptions -lcomctl32
// @license         MIT
// ==/WindhawkMod==
```

- The `@id` may contain only `0-9`, `a-z`, and `-`; `@version` must increase on every publish.
- `@include` and `@exclude` take executable names, paths, wildcards, or `%VAR%`; a process loads the mod when it matches an include and no exclude.
- With no `@architecture`, both `x86` and `x86-64` are built; name the ones you actually support.
- `@compilerOptions` carries the extra link flags the mod needs, such as `-lcomctl32`.

Settings live in the `// ==WindhawkModSettings==` block as YAML. Declare each option
before reading it, and free every string setting.

```cpp
// ==WindhawkModSettings==
/*
- Enabled: true
  $name: Enable the mod
- DelayMs: 100
  $name: Delay in milliseconds
*/
// ==/WindhawkModSettings==
```

- Windhawk 1.7.3 accepts only `$name`, `$description`, and `$options`; 2.0 adds `$format`, `$float`, `$min`, `$max`, `$dynamicSelect`, and `$showIf`/`$hideIf`.
- To target both, put each 2.0-only annotation on a line that starts with `#! `; 1.7.3 reads it as a comment and 2.0 strips the marker.
- Read integers with `Wh_GetIntSetting` and strings with `Wh_GetStringSetting`, then `Wh_FreeStringSetting` each returned string.

## Hooks and lifetime

The engine calls `Wh_ModInit`, applies the hooks, calls `Wh_ModAfterInit`, and, on
unload, calls `Wh_ModBeforeUninit`, removes hooks, then calls `Wh_ModUninit`.
`Wh_ModSettingsChanged` fires between load and unload when settings change.

- Return `TRUE` from `Wh_ModInit` when setup succeeds; `FALSE` unloads the mod and skips every later callback.
- Register every hook in `Wh_ModInit` with `Wh_SetFunctionHook` and keep the trampoline; call the original through it instead of the hooked target.
- Do not call `Wh_ApplyHookOperations` after `Wh_ModBeforeUninit` returns, and do not add hooks after that point; the engine removes them for you.
- Match the calling convention of the target (`WINAPI` for WinAPI); a missing convention is a common crash.
- Guard shared state against re-entrancy and multiple threads; a hook can run on many threads and can re-enter itself.
- Resolve symbols with `Wh_FindFirstSymbol`/`Wh_FindNextSymbol`/`Wh_FindCloseSymbol` and treat addresses as architecture-specific; never hard-code an address across builds.

## Debugging and porting

- Add `--optimize=0 --debug` to `@compilerOptions`, install the CodeLLDB extension in editing mode, and attach to the target PID or launch the process under the debugger.
- Watch the editor log (`Wh_Log`) for load failures, failed hooks, and settings errors before changing code.
- When porting, map each deprecated API to its current form, keep the metadata id, and raise `@version`; re-run the lifetime and re-entrancy checks after every replacement.
- Confirm the mod loads in every targeted process and unloads cleanly; a mod that hooks but never unhooks will crash the host on unload.

## Quality gates

- The metadata block parses, the `@id` matches its charset, and `@version` is greater than the previously published value.
- Every setting the code reads is declared in the settings block; every `Wh_GetStringSetting` result is freed.
- Every hook is registered in `Wh_ModInit`, calls its original through the trampoline, and uses the correct calling convention.
- No hook operation runs after `Wh_ModBeforeUninit`; shared state is safe under re-entrancy and multiple threads.
- The mod compiles with the declared `@compilerOptions` and the stated architectures.

## Output contract

Return the complete single-file mod, then a verification table with one row per
metadata key, setting read, hooked function, and implemented callback, marking each
`PASS` or `FAIL` with the exact line that proves it. For `review` and `port`, lead
with the ranked findings or the mapping table before the rewritten file.

## References

- [Metadata and settings](../../windhawk-mod-dev/references/metadata-settings.md) - every metadata key, the settings YAML shape, and the 2.0 annotations with 1.7.3 markers.
- [Hooks and lifetime](../../windhawk-mod-dev/references/hooks-lifetime.md) - callback order, hook registration, trampolines, re-entrancy, and symbol resolution.
- [Debugging and porting](../../windhawk-mod-dev/references/debugging-porting.md) - debug build flags, attach and launch, log reading, and API migration.
