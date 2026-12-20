---
name: winc-dev
description: Develop, validate, package, and install Winc editor plugins with a valid declarative manifest, working contribution targets, and correct registry or local-development steps.
---

# Winc Dev

Turn a request about the Winc editor into one validated plugin directory, a ranked
review of an existing plugin manifest, or an installation path the user can follow.
A Winc plugin is a declarative directory: a `plugin.json` manifest describes
metadata and contributions, and Winc loads the referenced themes, languages,
snippets, settings, commands, and buttons at runtime. This skill owns the manifest
fields, the contribution targets, the `winc plugin` authoring commands, local
development loading, and winc-registry publication. It does not write Rust code
for the Winc editor itself, design general-purpose VS Code extensions, or replace
the upstream schema and registry documentation.

## Contract

- Use when: a task creates, edits, reviews, packages, installs, or publishes a Winc plugin, or names `plugin.json`, `manifestVersion`, `winc plugin`, or winc-registry.
- Do not use when: the work is a VS Code extension that stays in VS Code, a Codex plugin, or Rust source inside the Winc editor.
- Owns: the declarative manifest, required and optional fields, contribution targets, locales, permissions, the `winc plugin new/check/pack/import-vscode` commands, local development loading, install sources, and registry registration.
- Inputs: the feature the plugin adds, an existing plugin directory or VS Code extension, the Winc version it targets, and the schema or registry docs when available.
- Outputs: a complete plugin directory plus a verification table naming every manifest field, every contribution target, every referenced file, and every command run.
- Compose with: none. This skill is self-contained; if broader repository or delivery rules are in scope, say so explicitly instead of depending on another plugin.
- Gates: `winc plugin check` reports no errors; every id is globally unique with at least two dot-separated segments; every path and locale reference resolves inside the plugin directory; the version is SemVer and matches the registration.

## Modes

| Mode | Use when | Workflow | Output |
| :--- | :--- | :--- | :--- |
| `author` | A new plugin must add a capability | Scaffold, declare the manifest, add contributions, localize, check, pack | Plugin directory and verification table |
| `review` | An existing plugin needs a defect pass | Parse the manifest, resolve every reference, audit permissions and compatibility, rank by load failure | Findings with exact fields and patches |
| `install` | A user must run an existing plugin | Identify the source, choose the install route, follow the trust prompt | Step-by-step install with the expected result |
| `publish` | A plugin goes to winc-registry | Check and pack, pin the commit, register, build and verify the index | Registration summary and evidence |

## Workflow

1. Read the request and pick a mode: a new capability is `author`, a defect in an existing plugin is `review`, an existing plugin the user wants to run is `install`, and a registry submission is `publish`.
2. Collect the target Winc version, the plugin id, the capability, and any existing directory, manifest, or VS Code extension; a plugin with no target version cannot claim compatibility.
3. Fix the contract before writing files: the id, the version, the `winc` constraint, the contributions, and the file references they need.
4. Write or trace the manifest against the sections below, resolving every contribution key against the schema rather than inventing names.
5. Run `winc plugin check` on the directory, fix every reported error, and only then verify against the quality gates and emit the output contract.

## Manifest essentials

Write `plugin.json` as UTF-8 JSON. Seven fields are required:

```json
{
  "manifestVersion": 1,
  "type": "declarative",
  "id": "acme.example",
  "name": "Example",
  "version": "1.0.0",
  "winc": ">=0.2.713",
  "license": "MIT"
}
```

- `manifestVersion` is the integer `1`; a missing or unknown version is rejected.
- `type` is `declarative`; the reserved `code` type is excluded from v1 registration.
- `id` is globally unique with at least two dot-separated segments of lowercase letters, digits, `_`, or `-`. The `winc.*` namespace belongs to official plugins.
- `version` is SemVer and must match the registration exactly.
- `winc` is a comma-separated list of constraints that must all match, each using `>=`, `>`, `<=`, `<`, or `=` with a full SemVer; a bare version requires an exact match.
- `license` is a non-empty SPDX expression when one exists.
- Optional fields are `description`, `permissions`, `platforms`, `requires`, `problemPatterns`, and `contributes`.

## Contributions and references

`contributes` accepts `themes`, `languages`, `grammarFragments`, `settings`, `inputs`, `languageServers`, `formatters`, `fixers`, `snippets`, `keybindings`, `commands`, `menus`, `buttons`, and `dialogs`. Each type must appear in the schema.

- Keep every referenced file inside the plugin directory; a path that escapes it is rejected.
- `permissions` lists the programs the plugin may start and is required by language servers, formatters, fixers, and commands. Use the bare `process` value to allow any program, or an object with `kind: "process"` and a `command` name, optionally with leading `args`.
- Menu, button, keybinding, and dialog entries must point at commands or dialogs that really exist; `winc plugin check` reports each dangling target.
- Interface strings use `%key%` references resolved by `locales/<locale>.json`; a missing translation is reported as a warning at the value.
- `README.md` may be any language; add `README.<locale>.md` translations. Winc selects an exact locale match, then the language, then the default.

## Authoring commands

The `winc plugin` subcommands run before the window opens and use the same checker as the editor:

- `winc plugin new <id> [-o <directory>]` creates a plugin directory named after the id, or at the output path, then checks it.
- `winc plugin check [<directory>]` checks a plugin directory, defaulting to the current directory, and reports each problem with its location.
- `winc plugin pack [<directory>] [-o <archive>]` checks first and writes `<id>-<version>.zip` only when there are no errors. The archive holds `plugin.json`, `locales/`, every referenced file, top-level `OVERVIEW.md` and its translations, and top-level files starting with `README`, `CHANGELOG`, or `LICENSE`. Dot files and symlinks are excluded, and identical inputs produce identical archives.
- `winc plugin import-vscode <extension> [-o <directory>]` converts declarative VS Code content into a plugin directory, then checks it. Snippets, languages with their `language-configuration.json`, and color themes are converted; other contributions and extension code are listed in the summary instead.

Exit codes are `0` for success, `1` for plugin errors or an unwritable result, and `2` for an unreadable source or a non-empty output directory.

## Install and develop

- From the editor, open Settings > Plugins and browse the official list served by winc-registry.
- To add a plugin manually, choose Add Plugin and pick a Git URL, a folder, or a ZIP archive. A repository source is read from `plugins/<directory>/plugin.json`, updates are checked against the default branch, and one source may hold up to 64 plugins, which then require a choice.
- To load development plugins, add the plugin directory as a development plugin and keep it active while editing. A development plugin stays enabled when its version or permissions change, but newly declared permissions need approval before they are granted.
- The plugin configuration root stores installed plugins under `plugins/`, and temporary staging directories use the `~winc-plugin-` prefix, so never name a real plugin directory with that prefix or start it with a dot.

## Registry publication

The registry pins a plugin directory to a full commit SHA, so published versions cannot change their contents.

1. Keep one directory per plugin with `plugin.json`, `README.md`, `LICENSE`, and any CHANGELOG, translation, or locale files, all referenced files inside the directory.
2. Run `winc plugin check` and `winc plugin pack` locally before proposing a registration.
3. Register the source with its exact version, commit, authors, and license, then run the registry tooling in the registry checkout: `python -m registry check`, `python -m registry build`, and `python -m registry verify`.
4. The registry validates identity, commit history, version consistency, manifest structure, required files, translations, and referenced assets without running plugin commands; maintainers review source, license, commands, permissions, and external dependencies.
5. Community source checks need a `GH_TOKEN` with read access to public repositories, and the empty registry builds offline.

## Quality gates

- `winc plugin check` reports no errors, and every warning is explained or fixed.
- The id has at least two segments and is globally unique, and the version is SemVer matching the registration.
- The `winc` constraint list is satisfied by the version actually targeted.
- Every referenced file, locale key, command, and dialog exists inside the plugin directory.
- Every program the plugin starts is covered by a `permissions` entry.
- The packed archive installs and the plugin loads without a manifest error.

## Output contract

Return the complete plugin directory or manifest, then a verification table with one
row per manifest field, contribution target, referenced file, and command run,
marking each `PASS` or `FAIL` with the exact evidence that proves it. For `review`,
lead with the ranked findings; for `install` and `publish`, lead with the ordered
steps and the expected result of each.

## References

- [Manifest fields](../../references/manifest.md) - required and optional fields, contribution types, permissions, locales, and the file rules.
- [Authoring commands](../../references/authoring.md) - the `winc plugin` subcommands, their options, archive contents, and exit codes.
- [Install and development](../../references/install.md) - marketplace browsing, manual sources, development loading, approval, and directory layout.
- [Registry publication](../../references/registry.md) - repository layout, registration, build and verify, licensing, and review.
