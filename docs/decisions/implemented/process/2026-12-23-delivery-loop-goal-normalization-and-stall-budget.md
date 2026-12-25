# Agent Note: Delivery-loop 的 Goal 契约标准化与有限停滞预算

Status: implemented

## Problem

delivery-loop 通过 Stop hook 与 `azflow goal` 让长任务跨上下文持续运行，但旧的进展判定会把“自我叙述”误当成“真实进展”，并在无法验证进展时没有有限上界：

1. `recordedMarker` 把 goal 文件中的 objective、done-when、next-step 和手写 `progress` 纳入 progress marker，`azflow goal note` 或改写目标即可重置 `noProgress`，导致只说不做也能无限续跑。
2. git marker 不可读时旧逻辑直接跳过 `noProgress` 计数，只剩 `maxIterations`（默认 1000）兜底，长时间运行却没有有效推进。
3. pending wait 与 transient retry 共用可变计数，且普通 pass 或两类回复交替出现即可刷新，恢复预算实际上没有上界。
4. `stalled`/`paused`/`abandoned` 的 goal 仍可能被 Stop hook 的普通 delivery ledger fallback 重新拉起，`AZFLOW_ALLOW_STOP` 也只在 goal 判定之后失效检查。
5. 用户用自然语言提出的模糊目标缺少统一、可验证的 Goal 契约，容易写成只有术语、没有验收与停止条件的空泛目标。

## Decision

- **进展只来自可验证状态**：`progressMarkerDetail` 由 base checkout 的 HEAD/index/工作树内容、所有 live worktree 的同类内容、delivery ledger 中描述交付状态的字段（status、issue、pr、branch、worktree、cleanupPending、review 的 headSha/round/score/verdict/cleanStreak）以及 review 报告内容哈希与最新 commit subject 组成。lease、task notes、更新时间、goal notes、next-step 与 objective 改写都不再改变 marker；相同 review 报告仅改 mtime 也不算进展。
- **不可读 marker 不再免计停滞**：git 不可读时保留最近一次已知 marker 并只记录一条降级 blocker，但该 pass 仍消耗 `noProgress` 预算，达到阈值后先给一次自动诊断、再进入 `stalled`。
- **共享且有限的恢复预算**：Goal schema 新增 `recoveryPasses`（旧 schema 缺失时按 0 读取）。pending wait 与 transient retry 共用该计数：wait 上限为 `maxNoProgress * WAIT_BUDGET_FACTOR`（默认 4×3=12），transient retry 额外受 `min(MAX_TRANSIENT_RETRIES, waitBudget)`（默认 3）约束；普通 pass、叙述或两类回复交替都不能刷新它，只有真实仓库/ledger 状态变化才清零 `noProgress`、`recoveryPasses`、`diagnosed` 并推进 checkpoint。`azflow goal resume` 与 `reopen` 也会清零 `recoveryPasses`。
- **Goal 状态优先于 ledger fallback**：Stop hook 在 `AZFLOW_ALLOW_STOP` 下立即允许结束；当 goal 存在且状态不是 `active`/`complete` 时直接允许结束，避免 `stalled`/`paused` 被普通 delivery 续跑复活；`stopContinuationDecision` 在 `goalPresent` 时只采用 goal 判定。
- **Goal 编写契约标准化**：`engineering-workflow.ts` 与 `plugins/engineering/references/workflow.md` 要求把自然语言请求语义化地写成一组紧凑字段：`Outcome / Scope / Constraints / Done when / Verify / Next / Stop when`。不得用关键词替换冒充理解，不得虚构命令、Issue ID 或结果；无法机器判定的 done-when 保持 manual 并要求证据，不能被弱化为“文件存在”。`goal-verify.ts` 的 issue/pr/commit/file 解析改为整句匹配，避免复合条件被误判为已机器验证。
- **不由插件设置 Native Goal 额度**：每个 `create_goal` 只传 `objective`，包括同一会话中完成前一个 Goal 后的新任务。先前只拒绝含预算的调用，需要模型重试；支持输入改写的宿主现在可由 `PreToolUse` 直接移除误传字段，避免把 `1` 或本地 `.azflow` pass/recovery 预算当作 token 额度。插件不改变宿主默认上限或本地续跑边界；详见 [Engineering 工作流](../../../../plugins/engineering/references/workflow.md#automatic-goal-selection)。
- **决策与提示可见化**：goal compass 显示 `Recovery allowance`，并为每条 done-when 显示验证方式（自动类型或 manual evidence 要求）；continuation/stall/retry/wait 文案明确“未满足条件不是无限循环的许可”，禁止自动 resume/reopen/replace/extend 以规避停滞。

## Alternatives considered

- **只限制 `maxIterations`**：默认 1000 次无效 pass 仍然耗时过长，且不能阻止自我叙述刷新续跑，不采用。
- **把 goal note / next-step 算作弱进展但限制次数**：仍然把模型自述当作进度来源，无法证明仓库状态变化，且与“可验证进展”目标冲突，不采用。
- **wait 与 retry 各自独立预算**：交替输出“等待 CI”和“网络错误”即可合计消耗双倍预算；共享一个 `recoveryPasses` 更简单也更有界，不采用独立计数。
- **在 `stalled` 后依赖模型自行停止**：模型可能继续写 goal 或触发 ledger fallback；由 Stop hook 和 `stopContinuationDecision` 强制非 active goal 结束更可靠。
- **让自然语言直接拼进 goal 而不做契约化**：会产生不可验收、不可停止的目标；保留自动写 goal 能力，但要求按固定字段做语义转换并保留未知事实，不采用纯关键词替换。

## Consequences

**收益**：重复无状态变化的续跑会耗尽有限预算并停在 `stalled`；无法读取 git 的环境也不再无限运行；wait/retry 组合不能在无进展时延长运行；停滞/暂停 goal 不会被 ledger fallback 复活；目标文本和 Stop 提示都朝向可验证的完成与停止条件。

**代价**：真正的远程工作（例如 PR 状态变化）只有在 ledger 或工作树留下可验证变化时才会续跑，单靠 `azflow goal note` 不会延长预算；git 不可读的环境会更早停住并要求用户处理环境，而不是盲目继续。

**验证证据**：

- `npm run typecheck` 通过。
- `node plugins/delivery-loop/tests/continuation.test.ts`：覆盖不可读 marker 有限停滞、goal note/next-step 不再算进展、wait/retry/普通 pass 交替不能刷新共享预算、真实文件变化才重置、lease/notes/timestamp 不算进展、相同 review 重写不算进展、unborn checkout 可测进展。
- `node plugins/delivery-loop/tests/goal.test.ts`：覆盖旧 schema 缺失 `recoveryPasses` 兼容为 0、compass 的 recovery allowance 与 manual verification 文案。
- `node plugins/delivery-loop/tests/goal-long-run.test.ts`：覆盖复合 done-when 条件保持 manual。
- `node plugins/delivery-loop/tests/delivery-hook.test.ts`：覆盖活跃 goal 的有限停滞、`AZFLOW_ALLOW_STOP` 立即放行、stalled/paused goal 不被 ledger fallback 复活。
- `node plugins/delivery-loop/tests/cli.test.ts`：CLI 断言通过。
- `node src/test-engineering-workflow.ts`：覆盖 `GOAL CONTRACT` 字段、语义转换与 subagent/禁用场景不注入，以及打包后的钩子对同一会话的下一项任务继续提示只传目标、移除误传额度、原样放行无预算调用。

**尚存缺口**：原生 Codex Goal 的 host 生命周期与使用上限仍由宿主控制；本决策约束的是本地 `.azflow/goal.json` 与 delivery-loop Stop/goal continuation。`in-progress` 的远程状态若未体现在 ledger 或 checkout 中，不会被视为进展。
