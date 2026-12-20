# winc-registry publication

The registry distributes Winc plugins. It reads a trusted `index.json`, downloads
the pinned GitHub source archive, and verifies the file digest for `source.path`
before installing only that directory. No separate release or package upload is
needed.

## Repository layout

Official and community repositories use one directory per plugin, even when the
repository holds a single plugin:

```text
plugins/
+-- example/
    +-- plugin.json
    +-- README.md
    +-- LICENSE
    +-- README.zh-CN.md
    +-- CHANGELOG.md
    +-- locales/
```

Keep every referenced file inside the plugin directory. Each plugin has its own
id, version, and license, and repositories may mix licenses per plugin. The root
README describes the repository, while each plugin README describes its features,
requirements, and usage.

## Registration

- A registration pins a directory to a full commit SHA, so a published version
  can never change its file contents.
- List authors explicitly: repository ownership and commit history do not
  establish authorship.
- A repository rename keeps identity when both GitHub ids match. A transfer needs
  proof of authorization plus the previous ids and a higher version.
- Status changes such as withdrawal, revocation, and restoration follow the
  contribution guide.

## Local verification

Run these in the registry checkout:

```sh
python -m registry check
python -m registry build
python -m registry verify
```

- `check` validates the proposal, and `verify` validates changed sources with the
  base branch tooling.
- `build` writes `dist/plugins/v1/`. The empty registry builds offline.
- For registered official plugins, prepare the cache once with the repository's
  CI script, and refresh it by fetching the default branch.
- Community source checks require a `GH_TOKEN` with read access to public
  repositories.
- A dirty or uncommitted checkout produces a `null` registry commit, so register
  only committed state.

## What the registry validates

- Repository identity and commit history.
- Version consistency between the registration and the manifest.
- Manifest structure, required files, and translations.
- References to themes, grammar fragments, snippets, and button icons.
- Catalog and file digests, without running plugin commands.

Maintainers additionally review source, license, commands, permissions, and
external dependencies. Winc itself checks runtime constraints, compatibility, and
local tools when it loads the plugin.

## Licensing

The registry uses the MIT License. Each plugin ships its own non-empty `LICENSE`
file and any required third-party notices, and the license text stays consistent
with the manifest.
