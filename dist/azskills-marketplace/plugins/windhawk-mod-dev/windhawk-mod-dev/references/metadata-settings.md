# Metadata and settings

This reference expands the metadata and settings blocks from
[windhawk-mod-dev](../../references/modules/windhawk-mod-dev.md). It lists the
keys the Windhawk engine reads, the settings YAML shape, and how to keep a mod
installable on both Windhawk 1.7.3 and 2.0.

## Metadata keys

The block is delimited by `// ==WindhawkMod==` and `// ==/WindhawkMod==`, and every
line inside is a `// @key value` comment.

| Key | Meaning |
| :--- | :--- |
| `@id` | Unique mod id; only `0-9`, `a-z`, and `-`. |
| `@name` | Display name; can be localized with `@name:<locale>`. |
| `@description` | One-line summary; can be localized. |
| `@version` | Version that must increase on each publish. |
| `@author` | Author name or nickname; can be localized. |
| `@github`, `@twitter`, `@homepage`, `@donateUrl` | Optional author links. |
| `@license` | License identifier, for example `MIT`. |
| `@include` | Executable names, paths, wildcards, or `%VAR%` the mod targets; repeatable. |
| `@exclude` | Executables to skip even when included; repeatable. |
| `@architecture` | `x86`, `x86-64`, `amd64`, or `arm64`; omit for both `x86` and `x86-64`. |
| `@compilerOptions` | Extra compiler and linker flags, for example `-lcomctl32`. |

The engine loads the mod into a process when the process path matches an
`@include` entry and no `@exclude` entry. Wildcards use `*` for any sequence and
`?` for a single character.

## Optional readme block

```cpp
// ==WindhawkModReadme==
/*
# Mod title
Markdown describing what the mod does and why it is useful.
*/
// ==/WindhawkModReadme==
```

Only images hosted on `https://i.imgur.com` and `https://raw.githubusercontent.com`
may be embedded.

## Settings block

```cpp
// ==WindhawkModSettings==
/*
- Enabled: true
  $name: Enable the mod
- Mode: labels
  $name: Mode
  $options:
    - labels: Show labels
    - none: Hide labels
- DelayMs: 100
  $name: Delay in milliseconds
*/
// ==/WindhawkModSettings==
```

- Values may be booleans, integers, strings, arrays of integers, arrays of strings, or nested groups.
- `$name`, `$description`, and `$options` are accepted by every supported Windhawk version.
- Integers only; for decimals, see `$float` in the compatibility section below.

## Windhawk 2.0 annotations

Windhawk 2.0 adds display and validation hints. None are localized and none change
what the mod reads.

| Annotation | Applies to | Effect |
| :--- | :--- | :--- |
| `$format` | string, or number with a range | `colorRgb`, `colorArgb`, `filePath`, `folderPath`, `fontFamily`, `hotkey`, or `slider`. |
| `$float` | number | Allows a decimal value. |
| `$min` / `$max` | number | Limits the value in the settings editor. |
| `$dynamicSelect` | string | A combobox whose options the mod provides at runtime. |
| `$showIf` / `$hideIf` | any setting | Hides a setting under a condition on another setting. |

## Compatibility with Windhawk 1.7.3

Windhawk 1.7.3 rejects any `$` key other than `$name`, `$description`, and
`$options`, and a mod whose settings block fails validation does not install. To
use the 2.0 annotations in a mod that must also install on 1.7.3, prefix each such
line with `#! ` (a `#`, a `!`, and one space):

```cpp
// ==WindhawkModSettings==
/*
- AccentColor: "#3399FF"
  $name: Accent color
  #! $format: colorRgb
- Opacity: "0.85"
  $name: Opacity
  #! $float: true
  #! $min: 0
  #! $max: 1
*/
// ==/WindhawkModSettings==
```

Rules for the marker:

- `#!` must be followed by exactly one space; a typo such as `#!$format` is an error.
- Only the annotations 1.7.3 rejects may be marked; marking `$name`, `$description`, or a setting itself is an error.
- Once a block has one marker, every 2.0-only annotation in that block must be marked.
- In a marked block, a `$float` default must be a string or an integer, never a decimal literal.

## Reading settings

```cpp
int delay = Wh_GetIntSetting(L"DelayMs");
PCWSTR mode = Wh_GetStringSetting(L"Mode");
// use mode
Wh_FreeStringSetting(mode);
```

Freed every string returned by `Wh_GetStringSetting`; integers need no cleanup.
