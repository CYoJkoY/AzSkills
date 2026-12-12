# Agent Note: Brotato Wiki 传输独立为 Writing 附属插件

Status: implemented

## Problem

Brotato Wiki 的 CLI 流程放在 Writing 内，编辑层与传输层绑死在一个插件里。用户指出该方式不够巧妙且速度不快，要求改用成熟的 Pywikibot 项目在 CLI 层编辑，把 Brotato Wiki 从 Writing 独立出来作为其附属插件，并用本地已安装的 pywikibot 包直连 API 快速更新。用户还要求图标使用《土豆兄弟》官方图标，并在右下角叠加与本仓库其他插件一致的 Doc 标识。

## Decision

新增独立插件 `plugins/brotato-wiki/`，在目录中以 `parent: "writing"` 挂到 Writing 下，与 `raea-visual` 挂到 `visual-production` 的模式一致。该插件自带清单、`skills/brotato-wiki/SKILL.md`、编辑/来源/CLI 参考、`scripts/wiki.ps1` 与 `scripts/wiki.py`，以及 512px 图标。`wiki.py` 通过 `pywikibot.Site(url=...)` 连接 `https://brotato.wiki.spellsandguns.com/api.php`，读取、历史、模板、下载、diff、预览均为只读；`publish` 使用 bot password 登录，校验草稿基线修订号后经 `Page.save` 保存，并回读新修订号。

Writing 保留编辑分支契约 `skills/modules/brotato-wiki.md`、编辑地图与来源参考，删除原 `plugins/writing/references/brotato-wiki/cli-workflow.md`（迁移到插件）。Writing 升至 7.18.0，新插件为 1.0.0。图标由官方 ICO 的 256px 帧最近邻放大到 512px 透明画布，叠加奶油色圆角药丸与深蓝 `Doc` 文字，沿用 `godot-dev`、`scriptcat-mod-dev` 的右下角标识样式。

## Alternatives considered

- 继续在 Writing 内保留 CLI：入口单一，但用户明确要求独立为附属插件，且会让 Writing 承担 Python 传输与凭据责任。
- 自己实现 MediaWiki API 客户端：无需第三方包，但用户明确要求使用成熟的 Pywikibot，重复实现登录、令牌、缓存与重试。
- 把插件作为 Writing 包的一部分：安装更省一步，但与“独立插件、可单独安装”的要求冲突，也会让 Writing 的打包闭包包含 Python 脚本。

## Consequences

只需写作与审核时安装 Writing；需要终端传输、认证或发布时再安装 `brotato-wiki`。插件不安装任何 Python 包，要求在环境中已有 Pywikibot 与 PowerShell 7，写操作需要用户自有的 bot password。Pywikibot 运行期生成的 `apicache/` 与 `throttle.ctrl` 已加入 `.gitignore`。打包回归断言插件独立构建、父级为 Writing、打包 CLI/图标/参考，且 Writing 不再打包 CLI 参考。

## Follow-up: 快速配置与可用性检测

用户随后指出手动配置麻烦，且不确定配置后能否正常使用。插件升至 1.1.0：`config` 通过 `Read-Host` 读取登录名与安全输入的 bot password，用 `[Environment]::SetEnvironmentVariable(..., 'User')` 持久化后立即运行检查；`check` 只读地报告 Python/Pywikibot 版本、站点可达性、登录身份以及 `edit`/`createpage` 权限，任何页面都不会被改动。退出码区分未配置凭据（2）、登录失败或缺少编辑权（1）与就绪（0）。沿用既有的 `BROTATO_WIKI_USER`、`BROTATO_WIKI_PASSWORD` 环境变量，不引入新的配置文件，也不检查 Pywikibot 自身的 `user-config.py`。

## Reversal: 传输层改为站点定制的最小 API 客户端

传输层选择由 [站点定制 API 客户端](2026-12-12-brotato-wiki-direct-api.md) 取代；此记录保留插件独立与 Writing 附属关系的决定。
