# Agent Note: Brotato Wiki MCP 服务从插件根目录启动

Status: implemented

## Problem

安装后的 `brotato-wiki` MCP 服务从未就绪。Codex 日志只记录 `omitting MCP server without an exact ready client server_name=brotato-wiki`，没有更具体的错误。`codex mcp get brotato-wiki --json` 显示传输参数仍是字面量 `${PLUGIN_ROOT}/scripts/mcp_server.py`，`cwd` 为空：钩子命令会展开 `PLUGIN_ROOT`，MCP 传输参数不会，Python 因此打不开脚本。

## Decision

`brotato-wiki` 2.2.1 的 `.codex-plugin/mcp.json` 改用相对路径 `scripts/mcp_server.py` 并设置 `cwd: "."`，与同机可用的 `context-mode` 服务一致：MCP 进程的工作目录是插件根目录，参数不再依赖任何占位符展开。打包测试断言这一形状（`args`、`cwd`），避免回归。

## Alternatives considered

- 保留 `${PLUGIN_ROOT}` 并依赖宿主展开：Codex 当前不展开 MCP 参数，服务无法启动。
- 写绝对安装路径：缓存目录随版本变化，不可移植。
- 用 shell 包装命令：多一层 shell 解析，在 Windows 上更易失败，仍要解决路径问题。

## Consequences

服务依赖宿主把插件根目录作为 `cwd`；真实 MCP 握手仍由同机手工会话验证。插件版本 2.2.1，`serverInfo.version` 同步。用户需执行 `codex plugin marketplace upgrade azskills` 并重装/刷新缓存后生效。
