# Agent Note: Brotato Wiki 通过插件内 MCP 应用完成网页登录

Status: implemented

## Problem

用户认为在终端里交互式输入 BotPassword 仍然麻烦，希望像应用一样点击后在网页里登录。Codex 插件可以随插件打包 MCP 服务（`mcpServers` 与 `.codex-plugin/mcp.json`），因此可以为 Brotato Wiki 提供一个本地网页登录入口，同时继续复用 [加密的持久登录会话](2026-12-12-brotato-wiki-persistent-session.md)。

## Decision

`brotato-wiki` 2.2.0 随插件打包一个只依赖 Python 标准库的 stdio MCP 服务 `scripts/mcp_server.py`，在 `.codex-plugin/mcp.json` 中声明为 `brotato-wiki`。它只暴露一个工具 `wiki_login`：调用时在 `127.0.0.1` 的随机端口启动一次性登录页，用浏览器打开，表单提交 BotPasswords 登录名和密码。

登录页只接受来自回环地址且 `Host` 与本次端口一致的请求，URL 含每次运行生成的随机 nonce，表单也必须回传同一 nonce。提交后服务端调用与 CLI 相同的 `Api.login` 和 `whoami`，确认已认证、未被封禁且拥有 `edit` 权限，再用 `save_session` 写入同一份 DPAPI 加密会话。密码只在内存中用于 API 登录，不落盘、不回显、不写日志；成功后页面提示可以关闭。

CLI 的 `login`、`logout`、`check` 等命令保持不变，MCP 不可用时仍可命令行登录。

## Alternatives considered

- 只在 CLI 中交互式输入：无需新增组件，但仍是用户认为麻烦的方式。
- 读取浏览器 Cookie 复用网页登录：用户已明确不采用，且浏览器运行时会锁定数据库、Cookie 随浏览器更新失效。
- 用浏览器编辑页面而不是 CLI：能复用登录状态，但比 CLI 慢，难以 diff 和审查，见 [CLI 职责划分](../architecture/2026-12-12-writing-brotato-wiki-cli.md)。
- 引入第三方 MCP 框架：网页登录和 API 调用所需逻辑很小，标准库即可完成，避免新增依赖。

## Consequences

插件多一个 MCP 进程，Node/Python 环境中需要 `python` 可执行文件在 PATH 上。登录页只在本次调用期间存在，超时后关闭。会话仍只对同一 Windows 用户和同一台计算机有效。

`src/test-brotato-wiki.py` 用本地 HTTP 服务器和替身登录覆盖页面与 nonce 校验、错误 nonce、字段缺失、登录失败提示、权限检查、会话保存与 MCP 握手/工具调用；打包测试断言 MCP 清单、服务文件与 `127.0.0.1`、`save_session` 等关键约束随插件分发。没有向真实 Wiki 写入页面，也没有在真实浏览器中完成一次登录。
