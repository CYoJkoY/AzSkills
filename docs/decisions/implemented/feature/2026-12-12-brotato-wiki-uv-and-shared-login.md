# Agent Note: Brotato Wiki 共用网页登录页并以 uv 运行 MCP

Status: implemented

## Problem

用户指出两点不足：CLI 的 `login` 仍在终端里交互式输入，没有可视化登录页；MCP 与 CLI 直接依赖 PATH 上的 `python`，而受限 PATH 下可能解析到 Microsoft Store 的占位 `python.exe`（0 字节，退出码 9009），服务因此启动失败。

## Decision

`brotato-wiki` 2.3.0 把登录页、`LoginState`、`LoginHandler`、`open_login` 和 `login()` 从 `scripts/mcp_server.py` 移入 `scripts/wiki.py`，CLI 的 `cmd_login` 与 MCP 的 `wiki_login` 工具共用同一实现：两者都在 `127.0.0.1` 随机端口打开浏览器页面，提交后校验 nonce、确认已认证且拥有 `edit` 权限，再用 DPAPI 保存会话。`mcp_server.py` 只保留 JSON-RPC 处理。

`.codex-plugin/mcp.json` 改为 `uv run --no-project python -B scripts/mcp_server.py`，`scripts/wiki.ps1` 优先使用 PATH 上的 `uv`（`uv run --no-project python`），没有 `uv` 时回退到 `python`。`--no-project` 让 uv 不读取或创建项目环境，只提供一个 Python 解释器。

## Alternatives considered

- 仅改 MCP 命令而保留终端登录：用户明确希望有可视化登录页。
- 在 MCP 中保留一份登录页副本：两处逻辑会漂移，测试也难以同时覆盖。
- 固定绝对 Python 路径：机器与解释器版本不同，不可移植。
- 依赖 `python` 并检查其健康度：仍需一个可用的解释器来源，uv 已在本机可用且自带 Python。

## Consequences

`uv` 仍需在 PATH 上；它没有 Store 占位可执行文件，且缺失时会回退到 `python`。`--no-project` 会在 stderr 打印一条无害的 WARN。登录页只在本次调用期间存在，超时后关闭。

`src/test-brotato-wiki.py` 覆盖共享页面与 nonce 校验、登录失败提示、权限检查、会话保存、CLI `login` 调用同一 `open_login`，以及 MCP 握手与工具调用；`src/test-package-plugin.ts` 断言 MCP 命令为 `uv`、登录页位于 `wiki.py`。未在真实浏览器中完成登录，也未向真实 Wiki 写入页面。
