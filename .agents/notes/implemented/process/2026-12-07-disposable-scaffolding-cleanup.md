# Agent Note: 交付前清理一次性验证脚手架

Status: implemented

## Problem

工程任务经常创建一次性的验证脚本、探针和工具文件。临时文件 manifest 只在 Stop 时兜底清理，代理在收尾前容易忘记主动删除，工作目录便留下碍眼的脚手架。用户希望最终交付的目录保持干净，并且只在清理失败时保留可恢复记录。

## Decision

一次性脚手架必须先登记再创建，并在最后一次验证或构建之后、交付之前主动清理：删除已登记的文件与空目录，或运行 manifest 的 `clean` 命令，然后确认每个路径都不存在。Stop 只作为安全网，不承担主要清理职责。脚手架不得进入提交或拉取请求。

清理失败时保留 manifest 与恢复记录，向代理暴露具体错误和 `inspect`、`clean`、`recover-lock` 命令；代理必须解决报告中的确切路径，并在最终结果里说明遗留内容和原因，不能声称目录已干净，也不能用通配符删除整个临时目录。

该要求写入 Engineering 必读工作流和 Taste 的角色提示，并由临时 manifest 回归测试验证“交付前清理”的提示和失败恢复信息。

## Alternatives considered

- 只依赖 Stop 清理：改动最少，但清理发生在会话结束时，任务中途交付的目录仍会残留脚手架，也容易在继续工作时被忽视。
- 自动识别并删除工作目录中的 JS 或临时目录：无需代理配合，但无法可靠区分脚手架与正式交付物，误删风险不可接受。
- 用通配符清空临时目录：简单，但会越过已登记的精确路径，破坏并发会话和其他任务的文件。

## Follow-up decision: verification artifacts block delivery

**Decision.** Treat every file created only for verification as disposable, including one-off validation scripts outside scratch directories. Before delivery, require successful manifest cleanup and audit task-created and untracked paths for unregistered disposable files. Keep a verification tool only as an intentional, tested, maintained deliverable.

**Alternatives.** Rely on the Stop hook alone; it runs at session end and deliberately fails open. Make manifest cleanup discover and delete unregistered files; ownership cannot be established safely and unrelated work could be removed. Adopt an explicit clean-plus-audit delivery gate and protect its instructions with regression tests.

**Consequences and evidence.** Delivery now stops before commit, pull request, and merge when cleanup fails or any task-created disposable artifact remains. Registered-only cleanup and its recovery safeguards stay unchanged. `src/test-package-plugin.ts` checks the workflow, manifest guide, user steering, and independent-agent instructions for the script classification, unregistered-path audit, and delivery block.

## Consequences

交付前的目录更干净，清理责任和失败报告更明确；代理需要多执行一次清理与核验，未登记的文件仍无法被清理器安全识别，因此“创建前登记”仍是硬性前提。验证证据来自 `src/test-temp-manifest.ts` 的回归断言以及 Engineering 工作流的类型检查和测试。
