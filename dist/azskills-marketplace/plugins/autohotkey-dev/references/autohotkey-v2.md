# AutoHotkey v2 reference

This reference is a compact working guide based on the official AutoHotkey v2
documentation, version 2.0.35. The official pages remain authoritative:

- [Scripting Language](https://www.autohotkey.com/docs/v2/Language.htm)
- [Functions](https://www.autohotkey.com/docs/v2/Functions.htm)
- [Hotkeys](https://www.autohotkey.com/docs/v2/Hotkeys.htm)
- [Hotstrings](https://www.autohotkey.com/docs/v2/Hotstrings.htm)
- [Scripts](https://www.autohotkey.com/docs/v2/Scripts.htm)
- [Variables](https://www.autohotkey.com/docs/v2/Variables.htm)
- [#Requires](https://www.autohotkey.com/docs/v2/lib/_Requires.htm)

## Syntax

v2 removed legacy command syntax. Function calls, quoted strings, expression
assignment, and structured control flow are the normal forms:

```ahk
#Requires AutoHotkey v2
#SingleInstance Force

message := "Hello " A_UserName
MsgBox message
Run "notepad.exe"

^!s::
{
    Send "Sincerely,{Enter}"
}
```

Function and method names must touch `(` when parentheses are used. Implicit
concatenation and explicit `.` concatenation require the documented spacing.
Variables are untyped; function locals are local by default. Use `global`,
`static`, closures, `&` ByRef parameters, default values, `unset`, and `?`
only when their semantics are intended.

## Structure and events

Global code runs in the auto-execute thread. Function, class, hotkey, and
hotstring definitions are loaded before normal execution and are not controlled
by `if` or loops. `#Include` acts as if the referenced file appeared at that
position. A hotkey is a declaration with `::`; use `#HotIf` for a context and
braces or a named function for multi-statement bodies. Modifier symbols include
`#` Win, `!` Alt, `^` Ctrl, `+` Shift, `*` wildcard, `~` pass-through, and `&`
custom combinations.

## Review checklist

- Reject v1 comma commands, `%var%` text expansion, legacy `If`, `Gosub`, and
  v1-only directives in v2 output.
- Check function locality, ByRef references, optional parameters, and object
  member access.
- Use `try/catch/finally` around fallible operations and validate paths and
  window/process targets.
- Check hotkey context, hook requirements, reentrancy, timers, and startup
  ordering.
- Keep the script UTF-8-safe and put `#Requires AutoHotkey v2` at the top.
