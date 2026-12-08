# Agent Note: Brotato Wiki 写作并入 Writing

Status: implemented

## Problem

Brotato Wiki 的工作是编写、翻译和审核 MediaWiki 文本，独立插件重复了 Writing 的安装入口。用户要求只保留 Writing 中的 Wiki 写作能力，并删除独立插件相关内容。

## Decision

将 Wiki 写作纳入 `document-writing` 的第三条分支，提供 `wiki-write`、`wiki-translate`、`wiki-audit` 模式。页面契约保留为从属参考，编辑与来源资料归入 `plugins/writing/references/brotato-wiki/`。Writing 升至 7.16.0；删除独立目录、市场条目、技能入口、游戏图标及其专属版权告知。

## Alternatives considered

- 保留独立插件并关联 Writing：维持原有安装入口，但不符合用户明确要求，仍重复分发。
- 在 Writing 中再建立一个可独立发现的 Wiki 技能：入口更显眼，但会重新引入重复契约；现有文档分支和路由已能承载此能力。

## Consequences

用户安装 Writing 即可进行 Brotato Wiki 写作。保留共享数据归属、模板兼容、版本/DLC/模组范围、翻译标识符和预览/发布规则。旧独立插件不再分发，已有安装应移除并改用 Writing。README 与 Steam 分支沿用各自检查，不受 Wiki 专属条件影响。

打包回归检查覆盖 Writing 路由可见性、三种模式、Wiki 契约与资料闭包，以及独立源目录和技能入口的移除。完整验证使用仓库的 `npm run check`；市场产物与全新构建逐文件比较。
