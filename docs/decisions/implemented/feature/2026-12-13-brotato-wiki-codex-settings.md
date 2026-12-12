# Agent Note: Brotato Wiki Codex 可视化配置

Status: implemented

## Problem

2.4.0 的 MCP 只有登录与读取工具，没有声明宿主设置能力，用户无法从 Codex
插件详情页面调整配置；CLI 的默认数量、超时和读取次数均写死在实现中。

## Decision

`brotato-wiki` 2.5.0 通过 `capabilities.experimental["openai/settings"]`
声明 `wiki_settings_read`、`wiki_settings_update`，遵循 OpenAI MCP Extensions
的 Structured Settings 协议。2.5.1 在标准
`capabilities.extensions["openai/settings"]` 和旧版
`capabilities.experimental["openai/settings"]` 同时声明设置工具，尝试支持
Codex Desktop 的 `server/discover`。读取工具提供 `outputSchema`、`structuredContent`
中的 schema/values/layout；更新工具接受 `{set: {...}}` 部分更新。

2.5.2 撤销 `server/discover` 的实现。用桌面端自带的 `codex.exe` 抓取真实握手
报文后确认：客户端先发 `server/discover`，但当前 rmcp 版本的 `DiscoverResult`
解析严格，服务器返回的 `supportedVersions`/`capabilities` 对象被判为无效，
客户端随即报 `expect initialized result, but received` 并中止启动，导致工具
全部不可用。相反，当 `server/discover` 返回 `-32601 Method not found` 时，
客户端回退到 `initialize`，握手成功，`tools/list` 正常返回。`initialize` 结果
中的 `openai/settings` 仍会被宿主读取，因此设置能力无需 discovery。

本地设置模块持久化至 `%APPDATA%\AzSkills\BrotatoWiki\settings.json`，不包含
密码或 Cookie。写入前验证全部字段与整数范围，并使用同目录临时文件原子替换。
搜索数量、请求超时、读取尝试次数、登录页有效期由 CLI/MCP/API 共用，显式参数
优先。API 站点不开放配置，登录和编辑仍不自动重试。

本地 Desktop 的设置布局提供登录与配置、连接检查、退出三个动作。登录页增加
相同配置表单，供未显示原生设置的客户端使用；保存后结束本次调用，避免等待超时。
MCP 协商兼容的 2024/2025 协议版本，保留现有旧客户端启动路径。

## Alternatives considered

- 修改 Codex 自身 UI 或自造 plugin.json 字段：插件不拥有宿主设置页面，无法保证加载。
- 实现 `server/discover`：实测会被客户端判为无效结果并中断握手，反而使工具不可用。
- 仅提供 CLI 配置命令：无法满足用户的可视化需求。
- 只增加原生控件：缺少旧宿主的可用入口，因此同时扩展现有登录页。

## Consequences

原生设置的呈现依赖宿主支持 `openai/settings`。本地 Codex Desktop 日志曾记录
`Loaded app settings`，证明该宿主成功读取过设置；设置按钮当前打开的是 MCP
服务器列表页，插件详情页上的渲染仍需用户确认。
自动测试覆盖协议声明、结构化读取/更新、配置持久化与非法更新拒绝、浏览器表单、
CLI/API/MCP 配置共享和显式覆盖。插件更新后需重新连接 MCP 以发现新能力。
未登录真实账号，未向 Wiki 写入页面。
