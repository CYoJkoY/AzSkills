# Agent Note: Brotato Wiki 插件改为只读指导者并移除 MCP

Status: implemented

延续：[2026-12-16-brotato-wiki-manual-uploads.md](2026-12-16-brotato-wiki-manual-uploads.md)、[2026-12-12-brotato-wiki-direct-api.md](2026-12-12-brotato-wiki-direct-api.md)、[2026-12-12-brotato-wiki-mcp-cwd.md](../feature/2026-12-12-brotato-wiki-mcp-cwd.md)

## Problem

此前插件虽然把图片上传改成了人工清单，但仍保留通过 API 直接编辑、创建和发布
页面的能力，并附带 `scripts/mcp_server.py` 与 `.codex-plugin/mcp.json`。
用户明确要求：这个插件永远不能直接修改 wiki 网页，无论用户如何直接要求，
都只能说明人类应该在浏览器里如何修改；既然只需要指导者，就不要再搭载
Brotato WIKI MCP。

只在提示词里写“不要编辑”不够：模型或用户都可能绕过说明，只要传输层和 CLI
仍然具备写能力，就存在误写的风险。约束必须由代码强制执行，而不是依赖
模型自觉。

## Decision

- 删除 `scripts/mcp_server.py` 与 `.codex-plugin/mcp.json`；插件清单
  `.codex-plugin/plugin.json` 不再声明 `mcpServers`，能力只保留 `Read`，
  `tools/catalog/plugins.json` 同步移除 `mcpServers`、把能力改为 `["Read"]`
  并将版本升到 `3.0.0`。打包产物 `dist/azskills-marketplace` 与
  `dist/zips/brotato-wiki.zip` 同步重建，不再包含这两个文件。
- `scripts/wiki_lib/api_client.py` 定义传输白名单
  `READ_ONLY_ACTIONS = {"query", "parse", "login"}`。`Api.request()` 在发出
  任何 HTTP 请求前拒绝其他 `action`（包括 `edit`、`createaccount`、
  `upload`、`delete`、`move`、`protect`、`block` 及 `stash` 等），抛出
  `CliError` 并说明插件是只读指导者。`request_multipart()` 直接拒绝，
  不再编码 multipart 请求体；`csrf()` 直接拒绝，不再请求或保存 CSRF 令牌，
  `self.token` 字段被移除。登录仅用于读取，账号是否拥有编辑权不再影响
  登录和只读查询。
- `scripts/wiki_lib/cli.py` 移除所有写命令（`publish`、`edit-entry`、
  `add-entry`、`edit-section`、`add-row`、`create`、`config` 等）及其实现
  （`save_text`、`require_summary`、`cmd_publish`、`cmd_edit_entry`、
  `cmd_add_entry`、`cmd_edit_section`、`cmd_add_row`、`cmd_create`、
  `cmd_config`）。保留只读查询、修订比较、内存预览与计划命令：
  `login`、`logout`、`info`、`check`、`search`、`get`、`history`、
  `templates`、`download`、`diff`、`preview`、`get-entry`、`preview-entry`、
  `preview-add-entry`、`preview-section`、`plan-entry`、`preview-row`、
  `file-info`、`plan-upload`。`preview` 系列只在内存中渲染，不保存任何
  页面。
- `scripts/wiki.ps1` 的 `ValidateSet` 只允许上述只读命令，删除
  `--summary`/`$Summary` 等写参数。`check` 只报告连通性、登录身份与账号
  是否拥有编辑权（仅供参考），明确输出未修改任何页面；没有编辑权的账号
  也能通过只读检查，匿名或被封禁账号仍然失败。
- `scripts/wiki_lib/settings.py` 与 `login_page.py` 移除 MCP/编辑相关设置
  说明，设置仍可通过本地登录页和 CLI 管理。`workflows.py`、`errors.py`、
  技能与参考文档同步为只读契约。
- 文档与测试契约：`skills/brotato-wiki/SKILL.md` 声明插件是
  `Brotato Wiki Read-Only Advisor`，禁止通过浏览器自动化、
  其他 API 客户端或其他工具代替用户修改；`references/cli-workflow.md`
  给出只读流程以及在 `https://brotato.wiki.spellsandguns.com/` 浏览器中
  手动编辑的步骤；`skills/modules/brotato-wiki.md`、
  `plugins/writing/references/brotato-wiki/editing.md`、`README.md`、
  `docs/codex.md`、`docs/brotato-wiki-manual-upload.md` 同步更新。
  `src/test-brotato-wiki.py` 与 `src/test-package-plugin.ts` 覆盖：
  写 action 与 multipart 在请求前被拒绝、`csrf()` 不可用、写命令及旧
  MCP 文件与清单字段不存在、登录不需要编辑权限、预览/检查不写页面、
  打包产物与文档契约符合只读要求。

## Alternatives considered

- 只保留 MCP 并删除写工具：MCP 服务器曾提供登录、检查、读取和设置工具，
  但用户已明确不需要 MCP，直接 CLI 更简单，也不会因为协议握手或工具发现
  失败而让助手自行寻找绕过路径。因此整体移除 MCP。
- 只靠提示词禁止编辑：无法在技术层面拦截写请求，模型或用户都可能让旧
  写命令被调用；传输层白名单和 CLI 删除命令才是可验证的强制边界。
- 保留 `publish` 但默认拒绝、要求显式确认：用户要求“无论用户说什么都
  禁止”，不存在可以放行的确认开关，因此直接删除命令与能力。
- 保留 `csrf()` 但不在 CLI 暴露：没有写操作就不需要 CSRF 令牌，保留它
  反而会诱使未来重新接入写路径；直接拒绝更安全，也简化测试。
- 删除所有登录/读取能力：插件仍需读取真实页面、修订、模板与文件元数据
  才能给出准确指导；只读查询与预览不修改站点，因此保留。

## Consequences

插件无法再通过任何 CLI 或 MCP 路径创建、编辑、移动、保护、删除页面或
上传文件；即使模型试图调用不存在的写命令，或直接构造写 action，命令表和
传输层都会在请求发出前拒绝。用户仍然可以获得基于真实页面和最新修订的
调研、差异对照、可复制的 wikitext、逐条目/逐章节预览、新条目计划与图片
上传清单，然后在浏览器中自己完成编辑并预览保存。

代价是助手不能替用户完成任何落盘修改，用户必须手动操作浏览器；`check`
仍会显示账号是否拥有编辑权，但这只是信息展示，不授予任何写能力。
`src/test-brotato-wiki.py`、`src/test-package-plugin.ts`、
`node src/check-marketplace.ts` 与 `npm run check` 是此约束的验证证据。
历史决策记录保留当时的事实，其中提及 MCP 或发布流程的内容不再代表当前
行为。
