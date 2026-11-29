# Debugging and porting

This reference expands the debugging and porting sections from
[windhawk-mod-dev](../../references/modules/windhawk-mod-dev.md). It covers the
debug build flags, attaching or launching under the debugger, reading the log, and
migrating deprecated API calls.

## Debug build

Add the debug flags to the metadata so the mod compiles with symbols:

```cpp
// @compilerOptions -lcomctl32 --optimize=0 --debug
```

## Set up CodeLLDB

1. Enter editing mode.
2. Press Ctrl+P, type `ext install vadimcn.vscode-lldb`, and press Enter.
3. Restore the Windhawk sidebar if the extension hides it.

## Attach to a running process

1. Press Ctrl+Shift+D to open Run and Debug.
2. Create a `launch.json` file, or add an "Attach to PID" configuration.
3. Set `request` to `attach`, remove `args` and `cwd`, and set `program`, or replace `program` with `"pid": "${command:pickMyProcess}"`.
4. Select the configuration and start debugging, then trigger the hooked code in the target.

## Launch a process under the debugger

1. Press Ctrl+Shift+D and create a `launch.json` file with a "Launch" configuration.
2. Set `program` to the target path, repeating each backslash twice.
3. Start debugging; the mod loads as the process initializes.

## Read the log first

- `Wh_Log` writes to the editor log when logging is enabled; check it before changing code.
- A mod that returns `FALSE` from `Wh_ModInit` unloads immediately; log the reason at the failure point.
- A failed `Wh_SetFunctionHook` means the target address or signature is wrong; log the result and the resolved symbol.

## Porting checklist

- Map each deprecated call to its current form and note the replacement in a table.
- Keep the `@id`; raise `@version` whenever behavior changes.
- Re-check the lifetime: every hook is set in `Wh_ModInit`, calls its trampoline, and is gone before unload.
- Re-check re-entrancy and thread safety after every replacement.
- If the port adopts Windhawk 2.0 settings annotations, mark them for 1.7.3 compatibility.

## Common failures

| Symptom | Likely cause | Fix |
| :--- | :--- | :--- |
| Mod does not install | Settings block rejected by 1.7.3 | Mark 2.0 annotations with `#! ` |
| Crash on unload | Hook left active past `Wh_ModBeforeUninit` | Remove or let the engine remove hooks before unload |
| Crash on first call | Wrong calling convention or signature | Match the target type and use `WINAPI` |
| No effect | Hook set outside `Wh_ModInit` | Register hooks in `Wh_ModInit` |
| Recursion or stack overflow | Calling the hooked target instead of the trampoline | Call the original through the trampoline |
