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

1. `findScopeProject(cwd)` - is this a delivery project at all?
2. the ledger continuation for a plain delivery task
3. `findGoalProject(cwd)` - then `advanceGoal` decides for a goal run
4. the loop guard (repeated tool calls, repeated replies, blank replies)

A failure anywhere before the block decision allows the turn to end. That is the
right default for a broken hook, and it is exactly why the hook must never be
given a reason to fail.

## Gate inventory

| Gate | Where | Fires when | Verdict |
| :--- | :--- | :--- | :--- |
| `goal-missing` | `findGoalProject` | no `.azflow/goal.json` above the cwd and no pin | by design; `AZFLOW_PROJECT` covers a host that runs elsewhere |
| `goal-status` | `advanceGoal` | status is `paused`, `stalled`, `complete`, `abandoned` | by design - the user asked for the stop |
| `no-progress` | `advanceGoal` | `maxNoProgress` passes changed nothing measurable | by design; the *measurement* had to stop lying first |
| `pass-budget` | `advanceGoal` | `iteration > maxIterations` after the two auto-extensions | by design |
| `review-floor` | `advanceGoal` | review score below 4.00, or the two repairs are spent | by design |
| `marker-unreadable` | `progressMarkerDetail` | git cannot be spawned, times out, or the buffer overflows | **was an interruption** - now fail-open |
| `recorded-evidence` | `recordedMarker` | a note records remote evidence the working tree cannot show | **was an interruption** - now counts as progress |
| `host-cwd` | `findGoalProject` | the host runs the hook outside the project | **was an interruption** - now `AZFLOW_PROJECT` |
| `wait-spent` | `advanceGoal` | the bounded wait for pending checks is spent | by design - a run that only waits still stalls |
| `stop-hook-active` | `delivery-stop.ts` | the host's second Stop in one turn, for a plain task | host limit - one continuation per turn |
| `autonomy` | `delivery-stop.ts` | `config.autonomy !== "full"` | by design - manual keeps its approvals |
| `planned-task` | `resumableDeliveryTasks` | the only open task is still `planned` | by design - a run does not start new work |
| `AZFLOW_ALLOW_STOP` | `delivery-stop.ts` | the caller asked for a deliberate stop | by design |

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

`advanceGoal` treats only the first as unknown: the pass continues, `noProgress`
is untouched, the last known marker is kept, and one blocker records that the
marker is degraded so the next pass does not have to rediscover it. The
iteration budget still bounds the run, so a machine that can never measure
progress is stopped by `maxIterations` rather than by a false stall.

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
its own budget instead: `WAIT_BUDGET_FACTOR` (3) times `maxNoProgress` passes,
twelve by default. Once that is spent the pass counts like any other, so a run
that only ever waits still reaches the stall rules.

### Recorded evidence was invisible to the marker

`azflow goal note` is how a run records what the working tree cannot show: a pull
request whose checks went green, a review that landed, an issue that closed. The
marker hashed the ledger, the checkouts and the review reports - but not the goal
file the note is written to, so the one channel for remote evidence was the one
channel the marker ignored. A run that spent a pass waiting for GitHub looked
exactly like a run that spent a pass idling.

`recordedMarker` fingerprints the goal's authored content: the objective, the
done-when criteria, the next step, and the progress entries nobody but the run's
author wrote. The pass bookkeeping `advanceGoal` writes itself - its `(auto)`
progress lines, its blockers, the iteration and the timestamps - is deliberately
excluded, or the marker would move on every pass and no run would ever be idle
again.

That exclusion also forced a fix in `createGoal`: the marker is now taken
*after* the goal file exists. Taken before, it could not see the goal it was
recording and every new goal started by looking like it had already advanced,
which quietly disabled the stall rules for the first two passes.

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
| unreadable marker | `Error: spawnSync git ENOENT` out of `progressMarker` | resolves, `unreadable: true`, marker still fingerprints the ledger |
| readable empty checkout | - | a directory with no repository is measured, not unreadable |
| unknown marker past the budget | the same throw, six passes in | six passes continue, `noProgress 0`, one blocker, last known marker kept |
| pinned project | `findGoalProject` returned `null` | `AZFLOW_PROJECT` resolves it; a stale pin resolves to nothing |
| pending checks | no such classification: the wait spent the budget | six wait passes report `WAITING FOR CHECKS`, then count normally |
| blind pass | the same throw, so the hook allowed the turn to end | a directive that still names the open task |
| review-only progress | - | a pass that produced only a review report resets `noProgress` |
| recorded remote evidence | `azflow goal note` left the marker untouched, so the pass counted as idling | a recorded note resets `noProgress` to 0 |
| cross-turn budget | - | two passes continue inside a budget of two, the third pauses |

The unbounded cases are covered by the existing `goal-long-run.test.ts`
(auto-extension, auto-repair) and `goal.test.ts` (stall, pause, transitions):
nothing here relaxes a safety limit, it only stops the limits from firing on the
wrong evidence.
