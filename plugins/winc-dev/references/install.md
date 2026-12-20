# Installing and developing Winc plugins

## From the official list

Open Settings > Plugins, browse the list served by winc-registry, and choose the
plugin. Winc downloads the source archive pinned by the registry entry, verifies
its digest, and installs only the registered directory.

## From a manual source

Choose Add Plugin and select one of:

- A Git URL: Winc clones the repository, looks for plugins under
  `plugins/<directory>/plugin.json`, and checks updates against the default branch.
- A folder: either one plugin directory, a repository root, or its `plugins/` directory.
- A ZIP archive: a packed plugin, optionally wrapped in one repository directory.

A source may hold up to 64 plugins. When it holds several, Winc asks which one to
install. Lookup does not recurse into nested directories, and dot directories and
symlinks are ignored.

## Development plugins

Add the plugin directory as a development plugin to load it while editing. The
editor reloads it on change, and it stays enabled when its version or permissions
change, but a newly declared permission is prompted and granted only after the
user allows it.

Approval is keyed by plugin id and version, so a changed manifest that adds
permissions asks again. Removing the development plugin entry unloads it.

## Directory layout

- Installed plugins live under `plugins/` in the plugin configuration root.
- Staging and replacement directories use the `~winc-plugin-` prefix.
- Hidden directories, such as repository metadata, are not read as plugins, so
  never name a real plugin with that prefix or a leading dot.
- Installation replaces a plugin directory only after the new copy is complete and
  verified, and an interrupted replacement is recovered on the next start.

## Trust prompts

Plugins declare the programs they may start in `permissions`. Review the prompt
and allow only the programs the plugin needs. A plugin with no matching permission
cannot start its command, formatter, fixer, or language server.
