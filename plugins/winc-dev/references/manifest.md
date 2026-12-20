# Winc plugin manifest

`plugin.json` is UTF-8 JSON with unique keys. The schema is published at
`https://winc.si/schema/plugin.schema.json`; set it as `$schema` so an editor can
complete and validate the file.

## Required fields

| Field | Rule |
| :--- | :--- |
| `manifestVersion` | Integer `1`. Missing and unknown versions are rejected. |
| `type` | `declarative`. Declare features in `contributes` and omit a top-level `main`. The `code` type is reserved and excluded from v1 registration. |
| `id` | Globally unique, at least two dot-separated segments of lowercase letters, digits, `_`, or `-`. `winc.*` belongs to official plugins. |
| `name` | Non-empty display name. |
| `version` | SemVer matching the registration exactly. |
| `winc` | Comma-separated constraints that must all match. Each uses `>=`, `>`, `<=`, `<`, or `=` with a full SemVer; a bare version means an exact match. |
| `license` | Non-empty declaration, at most 512 characters. Prefer an SPDX expression. |

## Optional fields

- `description`: one sentence on what the plugin adds.
- `permissions`: the programs the plugin may start.
- `platforms`: the operating systems the plugin supports.
- `requires`: external tools the plugin needs.
- `problemPatterns`: parsers for tool output shown as problems.
- `contributes`: the features the plugin adds.

## Permissions

Permissions are required by language servers, formatters, fixers, and commands.
Each entry is either the string `process`, which allows any program, or an object:

```json
{
  "permissions": [
    { "kind": "process", "command": "zig" },
    { "kind": "process", "command": "ruff", "args": ["format"] }
  ]
}
```

- `command` is a program name without a path, resolved through PATH, or a file in the plugin folder written as `${plugin:dir}/scripts/build.sh`.
- With `args`, the permission covers only commands with `"shell": false` that start that program with those leading arguments.
- A command that names a program by path needs `process` or a plugin-file permission.

## Contribution types

`contributes` accepts `themes`, `languages`, `grammarFragments`, `settings`,
`inputs`, `languageServers`, `formatters`, `fixers`, `snippets`, `keybindings`,
`commands`, `menus`, `buttons`, and `dialogs`. Every type used must exist in the
schema, and every referenced file must stay inside the plugin directory.

## Commands and targets

A command declares an `id` and either a Winc built-in action or an external program
with arguments and where it runs. Menus, buttons, keybindings, and dialog buttons
refer to commands or dialogs by id, so a renamed command breaks every target that
still uses the old id. `winc plugin check` reports each dangling target at the field
that points at it.

## Locales and variables

- A string value written exactly as `%key%` is replaced by the entry for `key` in `locales/<locale>.json`.
- Variables such as `${plugin:dir}` and `${project:root}` expand to plugin and project paths.
- Winc picks an exact locale match, then the language alone, then the default file.
- Keep translation files complete: a referenced key with no translation produces a warning at the value.

## Readme and license files

- `README.md` may be written in any language and is rendered as untrusted Markdown.
- `README.<locale>.md` files, such as `README.zh-CN.md`, provide translations, each non-empty UTF-8 text up to 1 MiB.
- Every plugin ships its own non-empty `LICENSE` file up to 1 MiB, consistent with the manifest, plus the third-party notices it needs.
