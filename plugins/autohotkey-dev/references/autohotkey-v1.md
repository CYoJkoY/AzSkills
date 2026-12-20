# AutoHotkey v1 reference

This reference is a compact working guide based on the official AutoHotkey v1
documentation, version 1.1.37.02. The official pages remain authoritative:

- [Scripting Language](https://www.autohotkey.com/docs/v1/Language.htm)
- [Functions](https://www.autohotkey.com/docs/v1/Functions.htm)
- [Hotkeys](https://www.autohotkey.com/docs/v1/Hotkeys.htm)
- [Hotstrings](https://www.autohotkey.com/docs/v1/Hotstrings.htm)
- [Scripts](https://www.autohotkey.com/docs/v1/Scripts.htm)
- [Variables](https://www.autohotkey.com/docs/v1/Variables.htm)

## Syntax boundary

AutoHotkey v1 supports both legacy command syntax and expressions. A command
starts at the beginning of a line and normally uses comma-separated parameters
and unquoted text:

```ahk
MsgBox, The time is %A_Hour% o'clock.
Run, notepad.exe, C:\
```

An expression uses quoted strings, variables without percent signs, and `:=`:

```ahk
message := "Hello " . A_UserName
MsgBox % message
if (count >= 1 && count <= limit)
    return StrReplace(message, "old", "new")
```

In a command parameter, `% ` forces expression evaluation. In unquoted text,
`%name%` expands a plain variable and the backtick escapes commas, percent
signs, and control characters. Use `:=` for assignment and `if (expression)`
for new code to avoid the ambiguity of legacy `=` forms.

## Structure

The auto-execute section runs from the top until `Return`, `Exit`, the first
hotkey/hotstring label, or end of file. Labels define subroutines for `Gosub`
and event labels; functions accept parameters, return values, and have local
variables. `#Include` inserts another file at its exact position, so include
order and an included `Return` can change startup behavior.

Hotkeys use `::` labels and the modifier symbols `#` Win, `!` Alt, `^` Ctrl,
`+` Shift, `*` wildcard, and `~` pass-through. Context-sensitive hotkeys use
`#If`; hotstrings use `:options:trigger::replacement` or a subroutine body.

## Review checklist

- Keep legacy command parameters and expression parameters distinct.
- Escape literal commas and percent signs in unquoted command text.
- Prefer function replacements such as `StrReplace`, `StrSplit`, `FileExist`,
  and `WinExist` when writing new v1 code.
- Check ByRef declarations, local/global resolution, and dynamic `%var%`
  references.
- Verify auto-execute ordering, labels, timers, hotkeys, and included files.
- Put `#Requires AutoHotkey v1` in the main file before runtime validation.
