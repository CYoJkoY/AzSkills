# Agent Note: Brotato Wiki 模块化、只读 MCP 工具与登录页会话面板

Status: implemented

## Problem

2.3.0 之后仍有多处不足：`wiki.py` 单文件承担会话加密、API 客户端、登录页与
CLI；`config` 命令悄悄把密码写入用户环境变量，与登录页功能重叠；MCP 只暴露
`wiki_login`，无法“点击即用”地检查、读取或搜索；登录页不显示当前会话状态，
也无法退出；浏览器打不开时只会静默等到 300 秒超时；MCP 的
`serverInfo.version` 是硬编码的 `2.3.0`，与清单靠人工同步；`uv run --no-project`
每次都在 stderr 打印一条 WARN；非回环 Host 头与浏览器失败路径没有测试。

## Decision

`brotato-wiki` 2.4.0：

- 把 `wiki.py` 拆成 `scripts/wiki_lib/`：`errors.py`、`session_store.py`
  （DPAPI）、`api_client.py`（MediaWiki API）、`login_page.py`（登录页与
  `open_login`）、`cli.py`（全部命令）。`wiki.py` 只保留入口。
- 新增 `scripts/run-python.ps1`：优先 `uv python find --no-project '>=3.10'`，
  直接执行找到的解释器，从而消除 `--no-project` 的 WARN；没有 uv 时回退到
  PATH 上的 `python`，并拒绝 Microsoft Store 的占位可执行文件。
  `wiki.ps1` 与 MCP 都经由它启动。
- `config` 标记为弃用：向 stderr 打印提示，不再写环境变量，而是转到 `login`。
- 登录页显示当前会话状态（有效、过期、被封锁、缺少编辑权），并提供退出按钮；
  退出后 `open_login` 立即结束，而不是等到超时。
- 浏览器打开失败时立即把 URL 打印到 stderr，便于手动打开。
- MCP 新增只读工具 `wiki_check`、`wiki_get`、`wiki_search`；写入仍只走 CLI 的
  显式确认流程。`serverInfo.version` 改为读取 `.codex-plugin/plugin.json`。

## Alternatives considered

- 继续保留单文件：会话、API、登录页和 CLI 互相混杂，测试只能整体打补丁。
- 让 `config` 继续写环境变量：与加密会话重复，且把密码留在用户环境中。
- MCP 暴露写入工具：绕过 `publish` 的摘要、基线校验与用户批准。
- 使用 `uv run --no-project python`：功能正确但每次打印 WARN；`python find`
  只多一次进程调用。

## Consequences

`uv` 仍是最佳解释器来源，缺失时依赖 PATH 上的 `python`。登录页只在本次调用
期间存在。MCP 的只读工具与 CLI 共用同一实现，因此行为不会漂移，但它们仍会
访问网络并复用已保存的会话。

`src/test-brotato-wiki.py` 覆盖非回环 Host 头被拒绝、浏览器失败提示、超时、登录页
退出、`config` 弃用、只读工具与清单版本；`src/test-package-plugin.ts` 断言新的
启动方式、模块文件随插件分发，以及 MCP 不包含写工具。未在真实浏览器中完成登录，
也未向真实 Wiki 写入页面。
