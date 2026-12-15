# Agent Note: 交付前临时文件闸门与拒绝不可证明的回收

Status: implemented

## Problem

跨会话接管只解决了“下一次对话开始时清理”，但没有解决“本轮结束前是否真的干净”。Stop 清理失败只发警告，开发者可以带着遗留继续提交、推送、建 PR，于是垃圾被 quietly 累积。另一个风险是孤儿回收：manifest 丢失时只凭会话前缀删除，若误删非空目录会连同未登记的、可能仍有价值的内容一起删掉。

## Decision

- 孤儿回收（manifest 丢失）只删除普通文件和**已确认为空**的目录；非空目录一律保留并计入 `kept`，因为其中的内容未被登记，无法证明可弃。
- 新增离线清理 `cleanupOffline` / `offline-clean <session>`：不读转录，只按 manifest 登记的精确路径清理；manifest 丢失时只按精确前缀、超过过期时间、且非空目录排除、存活锁跳过的规则回收。
- PreToolUse 在交付边界（`git commit|push|merge`、`gh issue|pr` 的 create/merge/edit/comment/close）前运行 `temporaryGateStep`：若项目相关根目录仍有无法证明可弃的残留，则 `deny` 该命令并列出精确路径。
- Stop 在清理本会话后运行同一离线检查；有残留且非重复 Stop 时 `decision: block` 一次，重复 Stop 只报告不循环。

## Alternatives considered

- 只依赖 Stop 警告：不阻断交付，遗留会持续累积，因此不采用。
- 孤儿回收直接递归删除前缀匹配目录：可能删掉未登记内容，违反“精确、可验证、fail-closed”，不采用。
- 交付前读取转录判断活跃会话：交付闸门不应依赖转录可用性，离线按锁、过期时间和精确路径即可，因此不采用。

## Consequences

带遗留的提交/推送/PR 会被拦截，必须先把精确路径处理干净；非空孤儿目录需要人工检查而不是被自动删除。`src/test-temp-manifest.ts` 覆盖登记路径离线清理、存活锁保留、非空孤儿保留并阻断交付、清理后放行、Stop 只打断一次；`plugins/delivery-loop/tests/guard.test.ts` 覆盖交付边界的识别。
