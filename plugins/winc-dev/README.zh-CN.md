# Winc Dev

打开 Winc 仓库后，编辑器工具栏会显示 **Cargo 检查**、**Cargo 测试**和**启动 Winc**。插件通过 Winc 的声明式命令在终端标签页中启动 Cargo；不会在后台自动构建或测试。

## 命令

- **Cargo 检查**运行 `cargo check --workspace --all-targets`。
- **Cargo 测试**运行 `cargo test --workspace`。
- **启动 Winc**运行 `cargo run -- --new-instance`。
- **检查 Winc 插件**针对当前项目根目录运行 `winc plugin check`。

当项目包含 `Cargo.toml` 或 `rust-toolchain.toml` 时，工具栏按钮会显示。所有命令也可从命令面板调用。

## 环境要求

- Rust 和 Cargo；使用项目配置的工具链。
- 使用**检查 Winc 插件**时，需要在 `PATH` 中找到 `winc`。

## 开发安装

在 Winc 中选择**设置 > 插件 > 添加插件 > 加载开发插件**，然后选择此目录。重启 Winc 可卸载开发插件。

## 许可证

MIT，详见 [LICENSE](LICENSE)。
