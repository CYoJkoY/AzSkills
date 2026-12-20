# Winc Dev

开发 Winc 时，打开 Winc 仓库即可在编辑器工具栏中使用 **Cargo Check**、**Cargo Test** 和 **Run Winc**。插件通过 Winc 的声明式命令启动 Cargo，不会在后台自动运行构建或测试。

## 命令

- **Cargo Check** runs `cargo check --workspace --all-targets` in a terminal tab.
- **Cargo Test** runs `cargo test --workspace` in a terminal tab.
- **Run Winc** runs `cargo run -- --new-instance` in a terminal tab.
- **Check Winc Plugin** runs `winc plugin check` against the current project root.

The toolbar buttons appear in projects containing `Cargo.toml` or `rust-toolchain.toml`. Commands remain available in the command palette.

## Requirements

- Rust and Cargo, using the toolchain configured by the project.
- `winc` on `PATH` to use **Check Winc Plugin**.

## Install for development

In Winc, open **Settings > Plugins > Add Plugin > Load Development Plugin** and select this directory. Restart Winc to unload the development plugin.

## License

MIT. See [LICENSE](LICENSE).
