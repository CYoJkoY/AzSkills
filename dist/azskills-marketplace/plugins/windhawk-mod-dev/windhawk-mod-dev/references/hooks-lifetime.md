# Hooks and lifetime

This reference expands the hook and lifetime sections from
[windhawk-mod-dev](../../references/modules/windhawk-mod-dev.md). It covers the
callback order, function-hook registration, trampoline discipline, re-entrancy,
and symbol resolution.

## Callback order

For a mod loaded before the target process starts executing:

1. `Wh_ModInit` runs on the main thread; register hooks here and return `TRUE` on success.
2. The engine applies the registered hook operations.
3. `Wh_ModAfterInit` runs after hooks are in place.
4. `Wh_ModSettingsChanged` runs whenever the user changes settings.
5. On unload, `Wh_ModBeforeUninit` runs before hooks are removed.
6. The engine removes the hooks.
7. `Wh_ModUninit` runs after hooks are removed.

When the mod loads into a process that is already running, every event runs on the
Windhawk engine thread instead of the main thread.

## Function hooks

```cpp
using CreateFileW_t = decltype(&CreateFileW);
CreateFileW_t CreateFileW_Original;

HANDLE WINAPI CreateFileW_Hook(LPCWSTR name, DWORD access, DWORD share,
                               LPSECURITY_ATTRIBUTES sa, DWORD disposition,
                               DWORD flags, HANDLE templateFile) {
    // inspect or change arguments
    return CreateFileW_Original(name, access, share, sa, disposition, flags, templateFile);
}

BOOL Wh_ModInit() {
    return Wh_SetFunctionHook((void*)CreateFileW, (void*)CreateFileW_Hook,
                              (void**)&CreateFileW_Original);
}
```

- Register in `Wh_ModInit`; the engine applies the operations after it returns.
- Always call the original through the trampoline, never the hooked target, or the mod recurses into itself.
- Match the target's calling convention; WinAPI functions use `WINAPI`.
- `Wh_ApplyHookOperations` is slow; prefer setting every hook in `Wh_ModInit` so it is never needed.
- Do not register or remove hooks after `Wh_ModBeforeUninit` returns.

## Re-entrancy and thread safety

- A hook may run on many threads at once and may re-enter itself; guard shared state with a lock or an atomic.
- Keep the hooked path short; blocking or allocating under a lock can deadlock the host.
- Never call into code that can re-enter the same hook without an explicit re-entrancy guard.

## Symbol resolution

```cpp
WH_FIND_SYMBOL symbol;
HANDLE search = Wh_FindFirstSymbol(GetModuleHandleW(L"comctl32.dll"), nullptr, &symbol);
if (search) {
    do {
        // match symbol.symbol against the wanted name
    } while (Wh_FindNextSymbol(search, &symbol));
    Wh_FindCloseSymbol(search);
}
```

- Resolve symbols per architecture; an offset valid for `x86-64` is wrong for `x86` and `arm64`.
- Prefer exported names and symbol enumeration over hard-coded offsets that break on the next update.
- `Wh_Disasm` helps confirm that a resolved address is the intended instruction.
- Cache an expensive symbol enumeration once per binary version rather than on every call.

## Local storage

- `Wh_GetIntValue`/`Wh_SetIntValue`, `Wh_GetStringValue`/`Wh_SetStringValue`, and `Wh_GetBinaryValue`/`Wh_SetBinaryValue` persist values across sessions.
- `Wh_DeleteValue` removes a stored value.
- `Wh_GetModStoragePath` returns a directory for files; the directory is removed when the mod is removed.
