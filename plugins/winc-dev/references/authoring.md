# Authoring commands

`winc plugin <command>` runs before the editor window opens, reads the directory
the same way development plugins are read, and prints results in the system
language. When a file or directory named `plugin` exists in the current directory,
`plugin` is treated as an operand instead of a subcommand.

## new

`winc plugin new <id> [-o <directory>]`

Creates the same plugin directory as the editor's New Plugin action, named after
the id in the current directory unless `-o` gives another path, then runs the same
check as `winc plugin check`. The display name is derived from the id and can be
changed in the locale files.

## check

`winc plugin check [<directory>]`

Checks a plugin directory, defaulting to the current directory, and prints each
problem with its location in the manifest. It parses the manifest, reports unknown
or invalid fields, resolves references to files, locales, commands, and dialogs, and
uses the editor's built-in command list, so a name without a dot is treated as a
built-in command.

## pack

`winc plugin pack [<directory>] [-o <archive>]`

Checks the directory and, when there are no errors, writes an installable ZIP.
Without `-o` the archive is `<id>-<version>.zip` in the current directory. A
directory holding several plugins must be packed one subdirectory at a time.

The archive contains, all at its root:

- `plugin.json`.
- `locales/` files.
- Every file the manifest references, including files referenced by commands,
  candidate-listing commands, and process permissions written with
  `${plugin:dir}/`.
- Top-level `OVERVIEW.md` and `OVERVIEW.<locale>.md`.
- Top-level files whose names start with `README`, `CHANGELOG`, or `LICENSE`.

Files starting with a dot, symlinks, and anything reachable only through them are
excluded. Entries are sorted by path with fixed timestamps, so identical files
always produce an identical archive.

## import-vscode

`winc plugin import-vscode <extension> [-o <directory>]`

Converts a VS Code extension directory into a new plugin directory, then checks
the result. Without `-o` the directory is `<publisher>.<name>-winc` in the current
directory.

- Converted: snippets, languages with their `language-configuration.json`, and
  color themes.
- Listed in the summary instead: grammar files, keybindings, commands, menus, and
  the extension code itself.
- Only files inside the extension directory are read; a file that resolves outside
  it through a symlink is skipped.

## Exit codes

| Code | Meaning |
| :--- | :--- |
| `0` | Success. |
| `1` | The plugin has errors, or the result could not be written. |
| `2` | The plugin or extension directory could not be read, or the output directory is not empty. |
