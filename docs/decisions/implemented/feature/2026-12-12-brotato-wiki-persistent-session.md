# Agent Note: Brotato Wiki 使用加密的持久登录会话

Status: implemented

## Problem

用户希望 Brotato Wiki 的 CLI 与浏览器联动，复用登录状态，从而不必每次读取或发布都重新配置 BotPassword。浏览器页面编辑比 CLI 慢，因此目标不是改用网页界面，而是让 CLI 登录一次后复用会话。直接读取浏览器 Cookie 库需要关闭浏览器、解密 Chromium Cookie，并且会随浏览器更新失效，不是稳定方案。站点定制的 API 客户端背景见 [Brotato Wiki 使用站点定制的标准库 API 客户端](../architecture/2026-12-12-brotato-wiki-direct-api.md)。

## Decision

`scripts/wiki.py` 新增 `login` 与 `logout`。`login` 用 BotPassword 登录，确认账号已认证、未被封禁且拥有 `edit` 权限后，只把 Cookie 会话序列化，用 Windows DPAPI（当前用户作用域，附带固定 entropy）加密，写入 `%APPDATA%\AzSkills\BrotatoWiki\session.bin`。BotPassword 本身不落盘。

每个进程启动时解密会话到内存 CookieJar。`check` 与 `publish` 优先复用有效会话，只有会话缺失或失效时才回退到 `BROTATO_WIKI_USER` / `BROTATO_WIKI_PASSWORD`；公开读取命令在会话可用时也携带它。`config` 命令保留，继续写入旧环境变量。`logout` 删除本地会话文件。

## Alternatives considered

- 浏览器编辑页面：能直接复用浏览器登录，但比 CLI 慢，难以 diff、审查和批量处理，见 [CLI 职责划分](../architecture/2026-12-12-writing-brotato-wiki-cli.md)。
- 直接读取浏览器 Cookie：无需登录提示，但浏览器运行时数据库被锁定，Chromium Cookie 还需 DPAPI/AES-GCM 解密，易随浏览器更新失效，且让插件进程接触其他站点的 Cookie。用户已明确不采用 Cookie 导入。
- 每次使用环境变量中的 BotPassword：无需额外文件，但每次会话重新登录，且明文凭据长期存在于用户环境。

## Consequences

只有同一 Windows 用户、同一台计算机能解密会话；复制文件到别处无效。会话过期或被 wiki 注销后需要重新 `login`。DPAPI 依赖 Windows，非 Windows 环境仍可使用环境变量凭据，但 `login` 持久化不受支持。

`src/test-brotato-wiki.py` 用临时目录和替身加解密函数覆盖会话保存、解密复用、文件不含明文与 `logout` 删除；`check` 与 `publish` 复用会话的路径由 mock 覆盖。真实 DPAPI 加解密的往返由本机探针验证，未向真实 Wiki 写入测试页面。
