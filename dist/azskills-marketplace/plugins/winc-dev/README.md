# Winc Dev

A Codex plugin for developing or installing Winc editor plugins. The skill covers
the declarative manifest, contribution targets, localization, permissions, the
`winc plugin` authoring commands, local development loading, and publication
through winc-registry.

## Modes

- `author`: scaffold and write a new plugin, then check and pack it.
- `review`: audit an existing plugin manifest and rank defects by load failure.
- `install`: choose the right source and walk through the install and trust steps.
- `publish`: pin a commit and register the plugin in winc-registry.

## References

- `references/manifest.md`: required and optional fields, contributions, permissions, locales.
- `references/authoring.md`: `winc plugin new`, `check`, `pack`, and `import-vscode`.
- `references/install.md`: marketplace, manual sources, development plugins, directory layout.
- `references/registry.md`: repository layout, registration, build and verify, licensing.

## License

MIT. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
