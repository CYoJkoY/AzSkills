# Agent Note: Brotato Wiki 共享数据模板逐条目编辑

Status: implemented

## Problem

`Template:Character Data`、`Template:Item Data` 和 `Template:Weapon Data` 在一页中保存大量独立条目。此前只能整页 `publish`：先把全部条目拼成表格或整页文本，再一次写入。任何一处错误都会覆盖其他条目，且缺少“只改一个条目”的 CLI 与 MCP 工具。用户要求编辑工具可用，并把流程改为一个物品/武器/角色接着一个更新。

## Decision

新增 `scripts/wiki_lib/entry_editor.py`，只对上述三个数据模板生效。条目以行首 `|key =` 为边界，带缩进的内部行（如 `|#default=-`）不算新条目。`get_entry` 与 `replace_entry` 要求目标 key 恰好出现一次；替换文本必须恰好包含一个同 key 的顶级条目，其他条目与页面前后内容原样保留。

CLI 增加 `get-entry`、`preview-entry`、`edit-entry`，并接受 `--key`、`--text`。`preview-entry` 与 `edit-entry` 必须提供 `--base`（`get-entry` 返回的修订号）；页面修订号不一致时在任何写入前拒绝。`edit-entry` 复用整页保存路径：`baserevid`、`basetimestamp`、`assert=user`，保存后回读修订号与正文并核对。`publish` 与新命令共用同一保存函数，不再各自实现。

MCP 暴露只读的 `wiki_get_entry`、`wiki_preview_entry` 和写入的 `wiki_edit_entry`；后者要求 `base_revid` 与 `summary`，并标注为破坏性、非幂等。整页 `publish` 仍只留在 CLI。

## Alternatives considered

- 仍然整表一次写入：只需一次保存，但错误会波及其他条目，也无法验证单个条目的修订基线。
- 用通用 wikitext 解析器：能处理任意模板，但对这三个数据页的条目边界而言依赖过重；现有测试已覆盖边界与歧义。
- 仅保留 MCP、不提供 CLI：GUI 客户端方便，但脚本化与审阅需要可组合的命令行入口。

## Consequences

多条目变更现在需要多次“读取 → 预览 → 保存 → 回读”，比整页写入慢，但每次只改一个明确条目，并且有修订号冲突保护。非数据模板仍只能整页编辑。`src/test-brotato-wiki.py` 覆盖条目边界、保留其他条目、缺失/重复 key、非法模板、过期修订拒绝、保存后回读以及 MCP 参数校验；文档同步到插件与 Writing 分支。
