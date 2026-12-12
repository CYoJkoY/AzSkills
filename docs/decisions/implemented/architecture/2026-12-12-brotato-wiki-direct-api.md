# Agent Note: Brotato Wiki 使用站点定制的标准库 API 客户端

Status: implemented

## Problem

用户认为 Pywikibot 对只服务一个站点的插件过重，要求保留全部命令与认证接口，减少配置和依赖。此前选择见 [Pywikibot 附属插件](2026-12-12-brotato-wiki-pywikibot-affiliate.md)。Writing 附属关系与编辑职责继续有效。

## Decision

插件 2.0.0 的 `scripts/wiki.py` 仅用 Python 标准库直接访问该站点的 `api.php`。`urllib` 与内存 Cookie 会话处理请求、BotPassword 登录和 CSRF 令牌，不需要第三方包、框架配置或磁盘缓存。沿用 `wiki.ps1` 入口、全部既有命令和两个凭据环境变量；用法由 [CLI workflow](../../../../plugins/brotato-wiki/references/cli-workflow.md) 维护。

发布在读取最新修订后同时提交 `baserevid`、`basetimestamp` 与 `assert=user`，服务器也检查并发冲突。现有页使用 `nocreate`，新页使用 `createonly`，避免读取与保存之间发生删除或创建导致覆盖。`--force` 只允许接受已经变化的草稿基线，保留读取之后的服务器冲突保护。保存成功后回读修订号和正文匹配才报告成功。检查命令验证站点、登录身份、编辑权与账号封禁，始终不写页面。

实测出现过 TLS EOF；可读取请求有限重试，登录与编辑提交不重试。编辑的网络失败表示结果未知，要求回读页面再决定下一步。分页处理搜索、历史和模板查询的 continuation，避免更换传输层后丢失部分结果。

## Alternatives considered

- 保留 Pywikibot：成熟的多站点框架，但本插件只服务单站点，依赖与运行状态增加用户配置成本。
- 继续换用另一个 MediaWiki 包：减少代码维护量，但仍需安装第三方依赖；本任务需要的 API 子集很小。
- 浏览器自动化：可沿用网页交互，但依赖页面结构和浏览器会话，不适合作为快捷 CLI 的基础。

## Consequences

仅需 Python 3.10+ 和 PowerShell 7，用户现有 BotPassword 与环境变量可继续使用。API 子集、Cookie、错误与分页改由仓库维护，不承担通用 Wiki 框架的其他功能。独立安装及 Writing 附属关系不变。

`src/test-brotato-wiki.py` 用标准库 unittest 和本地假 API 覆盖会话、UTF-8、检查、保存参数、冲突与失败路径，纳入 `npm run check` 和 CI；真实站点仅验证读取、搜索、历史、模板、下载、diff、预览与无效凭据失败路径。没有向真实 Wiki 写入测试页面，成功发布由离线模拟验证。
