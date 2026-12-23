# Continuation

A delivery run lives or dies at one moment: the Stop hook's clean stop. That is
the only place the plugin can hold a turn open, so every gate below it can end
the turn instead. When one of them fires without a real reason, nothing reports
it: the run simply stops, the goal still says `active`, and the ledger still
holds the task.

This reference is the inventory of the gates that end a turn, what each one is
for, and which ones are allowed to fire. `references/continuity.md` covers the
repair of state that already drifted; this file covers why the run stopped in
the first place.

## The decision chain

`plugins/codex-plugin/hooks/delivery-stop.ts` runs, in order:

1. `AZFLOW_ALLOW_STOP` - an explicit deliberate stop ends the turn immediately.
2. `findGoalProject(cwd)` / `readGoal` - if a goal file exists and its status is
   not `active` or `complete` (for example `stalled`, `paused`, or `abandoned`),
   the turn ends. A terminal goal is never revived by the ledger fallback.
3. the loop guard (repeated tool calls, repeated replies, blank replies)
4. `advanceGoal` - the goal run decides continue, complete, pause, stall, or allow
5. `stopContinuationDecision` - the goal verdict is authoritative when a goal
   exists; otherwise the ledger continuation for a plain delivery task runs.

A failure anywhere before the block decision allows the turn to end. That is the
right default for a broken hook, and it is exactly why the hook must never be
given a reason to fail.

## Gate inventory

| Gate | Where | Fires when | Verdict |
| :--- | :--- | :--- | :--- |
| `goal-missing` | `findGoalProject` | no `.azflow/goal.json` above the cwd and no pin | by design; `AZFLOW_PROJECT` covers a host that runs elsewhere |
| `goal-status` | `delivery-stop.ts`, `advanceGoal` | status is `paused`, `stalled`, `complete`, `abandoned` | by design - the user asked for the stop, and the ledger fallback cannot revive it |
| `no-progress` | `advanceGoal` | `maxNoProgress` passes changed no verifiable repository/ledger state | by design; self-reported notes do not reset it |
| `pass-budget` | `advanceGoal` | `iteration > maxIterations` after the two auto-extensions | by design |
| `review-floor` | `advanceGoal` | review score below 4.00, or the two repairs are spent | by design |
| `marker-unreadable` | `progressMarkerDetail` | git cannot be spawned, times out, or the buffer overflows | the pass spends the bounded no-progress budget instead of looping forever |
| `recorded-evidence` | removed | a note claims remote evidence the working tree cannot show | not progress; only verifiable state changes count |
| `host-cwd` | `findGoalProject` | the host runs the hook outside the project | **was an interruption** - now `AZFLOW_PROJECT` |
| `wait-spent` | `advanceGoal` | the shared `recoveryPasses` wait/retry allowance is spent | by design - a run that only waits or retries still stalls |
| `stop-hook-active` | `delivery-stop.ts` | the host's second Stop in one turn, for a plain task | host limit - one continuation per turn |
| `autonomy` | `delivery-stop.ts` | `config.autonomy !== "full"` | by design - manual keeps its approvals |
| `planned-task` | `resumableDeliveryTasks` | the only open task is still `planned` | by design - a run does not start new work |
| `AZFLOW_ALLOW_STOP` | `delivery-stop.ts` | the caller asked for a deliberate stop | by design; checked before any goal block |

## What was repaired

### A marker that could not be read threw the whole turn away

`progressMarker` builds its fingerprint by running git. `runGit` threw on a
spawn error, so a missing binary, a hung `git status` on a slow filesystem, or a
`maxBuffer` overflow propagated out of `progressMarker`, out of `advanceGoal`,
and into the hook's `catch`, which allows the turn to end. A long run in a large
repository is the most likely place to meet that timeout, which is the worst
place to lose the run.

`runGit` now returns an empty answer instead of throwing, and the answers are
two different things on purpose:

- **`unreadable`** - git never ran. Nothing about the checkout was measured.
- **empty, but readable** - the directory is honestly measurable and holds no
  HEAD yet (no repository, or no commit). This is a real answer.

The first case (`unreadable`) keeps the last known marker and records one
degraded-marker blocker, so the pass does not overwrite good state with
emptiness. It is still scored against the no-progress budget: an unreadable
marker can no longer keep a run alive indefinitely. A long run on an
unreadable checkout gets its bounded diagnostic and stall window, then stops
instead of burning the whole iteration budget.

The second case keeps its old meaning, which is the point: narration alone is
still not progress, so a project with no repository still counts idle passes and
still reaches the stall rules.

### Pending checks spent the no-progress budget

A run waiting for CI cannot make the checks finish faster, and a transient retry
only covers three passes. After that, honest waiting looked identical to idling,
and the goal stalled while the pull request was still green-pending.

`isPendingChecks` recognises the wait (a small, deliberate subset of the
transient patterns: a network error is a failure to retry, a pending check is a
clock the run cannot wind forward). A wait pass reports
`AZFLOW GOAL RUN - WAITING FOR CHECKS`, keeps the no-progress counter, and spends
the shared `recoveryPasses` allowance instead: `WAIT_BUDGET_FACTOR` (3) times
`maxNoProgress` passes, twelve by default. Transient failures draw from the same
allowance, capped at `min(3, 3 * maxNoProgress)`. Alternating wait and retry
replies cannot refresh either counter; only a verified repository or ledger
change clears `recoveryPasses` (and `noProgress`). Once the allowance is spent
the pass counts like any other, so a run that only ever waits or retries still
reaches the stall rules.

### Self-reported evidence kept the run alive

The earlier `recordedMarker` hashed the goal's authored content (objective,
done-when, next step, and authored notes) and counted any change as progress.
That made `azflow goal note`, a rewritten objective, or a tweaked next step
indistinguishable from real work: a run stuck in a repeating loop could reset
its own no-progress budget just by narrating. The goal file is now excluded
from the progress marker entirely. `azflow goal note` remains a useful human
record, but it cannot replenish the no-progress counter or recovery allowance.

Progress reaches the marker only through verifiable state:

- the base checkout HEAD, index, and dirty working tree content;
- every live worktree's HEAD, index, and dirty working tree content;
- delivery-ledger task fields that describe delivery state (status, issue, PR,
  branch, worktree, cleanup flag, and review head/round/score/verdict/streak);
- the content hash of recent review reports and the newest commit subject.

Lease renewals, task notes, timestamps, identical rewrites of review reports,
and goal narration are deliberately excluded, so metadata churn cannot keep a
stuck run going.

### A non-active goal could be revived by the ledger fallback

`stopContinuationDecision` used to try the ledger continuation even after a goal
had stalled, paused, or been abandoned, and `AZFLOW_ALLOW_STOP` was checked only
after the goal verdict. Both are now fixed: a non-active goal ends the turn
before the ledger fallback, and the explicit stop escape wins immediately.

### The project was found only through the process cwd

`findGoalProject` walked up from `process.cwd()`. A host that starts the hook in
a different directory, or a session whose cwd was deleted when `azflow ship`
removed a worktree, resolved to "no goal", and the turn ended as if the run had
never started.

`AZFLOW_PROJECT` now pins the project. It is read first and verified: a pinned
path with no `.azflow/goal.json` resolves to nothing instead of being trusted, so
a stale value cannot make the loop act on the wrong repository. The upward walk
is unchanged, so a cwd in a subdirectory or in a task worktree still resolves to
the project goal.

## Host limits that stay

Three gates cannot be repaired from the scripts, because the host owns them:

- **One continuation per turn for a plain task.** The host sets
  `stop_hook_active` after the first block and the hook must respect it, or the
  two would argue forever. A plain task therefore gets one nudge per turn; a goal
  run has no such limit because `advanceGoal` carries its own budgets.
- **Autonomy is an explicit setting.** `config.autonomy !== "full"` keeps the
  turn in the user's hands. A run that must not stop is started with
  `azflow config set autonomy full`.
- **Closed hosts.** The hook cannot wake a suspended session, bypass usage
  limits, or run while the host is closed. `SessionStart` re-injects the compass
  and the ledger briefing when the project is reopened.

## Verification

`plugins/delivery-loop/tests/continuation.test.ts` covers one case per repaired gate, and
each case was red against the previous code:

| Case | Red before the change | Green after |
| :--- | :--- | :--- |
| unreadable marker | `Error: spawnSync git ENOENT` out of `progressMarker` | resolves, `unreadable: true`, marker still fingerprints the ledger and the pass spends the no-progress budget |
| readable empty checkout | - | a directory with no repository is measured, not unreadable |
| unknown marker past the budget | the same throw, six passes in | five passes continue, the sixth stalls with `noProgress 4`, one blocker, last known marker kept |
| pinned project | `findGoalProject` returned `null` | `AZFLOW_PROJECT` resolves it; a stale pin resolves to nothing |
| pending checks | no such classification: the wait spent the budget | six wait passes report `WAITING FOR CHECKS`, then count normally |
| blind pass | the same throw, so the hook allowed the turn to end | a directive that still names the open task |
| review-only progress | - | a pass that produced only a review report resets `noProgress` |
| recorded remote evidence | `azflow goal note` left the marker untouched, so the pass counted as idling | now a note does not reset `noProgress`; repeated narration stalls |
| shared recovery | wait/retry counters refreshed each other | alternating wait, retry, and idle replies stall inside the shared allowance |
| metadata churn | ledger file hash counted lease/notes/timestamps as progress | lease, notes, and timestamp changes do not move the marker; a stage transition does |
| review rewrite | review mtime counted as progress | an identical review rewrite or timestamp touch does not move the marker |
| unborn checkout | no HEAD meant no progress was visible | a real file in a repo with no commit yet is measured as progress |
| cross-turn budget | - | two passes continue inside a budget of two, the third pauses |

The unbounded cases are also covered by `goal-long-run.test.ts`
(auto-extension, auto-repair, transient retry, compound done-when criteria) and
`goal.test.ts` (stall, pause, transitions, legacy schema compatibility), while
`delivery-hook.test.ts` covers the Stop-hook goal/ledger interaction and the
explicit escape.
