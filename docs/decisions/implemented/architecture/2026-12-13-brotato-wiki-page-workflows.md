# Agent Note: Brotato Wiki 页面族、章节与新建流程

Status: implemented

## Problem

逐条目编辑只覆盖 `Template:Character Data`、`Template:Item Data` 和 `Template:Weapon Data` 的已有条目。真实的日常更新还包括：`Template:Enemy Data`、`Template:Boss Data`、`Template:Elite Data` 中的数据、文章页的单个章节、`Items`/`Weapons`/`Characters` 索引页中的表格行，以及全新条目页面的创建。每条都得手工整页编辑，速度慢且容易覆盖无关内容。

## Decision

按真实页面结构把编辑拆成四种窄操作，每次仍只保存一处：

- `entry_editor.py` 把数据模板扩展到六类。条目边界现在取所有顶级 `|key =` 行（含 `#default`），因此最后一个条目不会吞掉模板尾部。新增 `add_entry`，把新条目插在顶级 `#default` 之前，并拒绝已存在的 key。
- `page_editor.py` 提供 `replace_section`（按 `== Heading ==` 级别定位唯一下一章节边界，父章节含子章节，与 MediaWiki 语义一致）和 `insert_index_row`（在索引页锚点行前插入 `TableRowItem/Weapon/Character`）。
- `workflows.py` 提供六类页面骨架 `article_starter` 和 `new_entry_plan`：新条目的计划是 `create-page` → `add-data-entry` → `insert-index-row` 三个独立步骤，每步各自预览、修订校验、回读。
- `cli.py` 增加 `preview-add-entry`、`add-entry`、`preview-section`、`edit-section`、`preview-row`、`add-row`、`create`、`plan-entry`。`create` 使用 `createonly`，页面已存在时直接拒绝。

MCP 暴露对应的 `wiki_add_data_entry`、`wiki_edit_section`、`wiki_insert_index_row`、`wiki_create_page` 与只读的 `wiki_plan_new_entry`；写入工具都要求 `base_revid` 与 `summary` 并标注为破坏性。整页 `publish` 仍只留在 CLI。

## Alternatives considered

- 继续整页 `publish`：一次保存，但没有结构定位与修订保护，一个错误会覆盖整个页面。
- 只支持已有条目：无法处理新物品、新武器、新角色这类最常见的日常更新。
- 把多步计划做成一次原子保存：跨三个页面，无法共享一个修订基线，失败时也难以回滚；拆成独立步骤更安全。

## Consequences

一次新条目需要多次保存，但每步都可审阅、可回读、可单独中止。文档、插件清单与 catalog 版本同步到 2.7.0。`src/test-brotato-wiki.py` 覆盖多数据模板、条目插入位置、重复 key 拒绝、章节替换（含子章节）、索引行插入、创建页面的拒绝逻辑、计划结构与 MCP 参数校验。
