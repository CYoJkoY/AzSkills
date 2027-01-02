---
name: delivery-loop
description: Run a repository delivery loop that plans concurrent tasks as a dependency DAG with touch-scope leases, isolates each task in its own git worktree, scores reviews mechanically through independent Elephant-Goldfish reviewers, merges automatically on green evidence, and breaks out of dead loops.
version: 1.10.1
status: module
family: operations
modes: [init, plan, work, review, ship, recover, goal]
---

# Delivery Loop

Turn a repository's issue-to-merge work into a repeatable loop: one agent owns judgement and execution, concurrency comes from independent tasks, and review scoring and merging are mechanical. This module owns the task ledger, touch-scope leases, worktree isolation, computed review scoring, merge gates, and guards for manual merges, sub-agent spawns outside review windows, dead loops, and long-horizon goals. It does not own project build commands, architecture choices, or shipped code content.

## Contract

- Use when: a repository needs issue-to-merge delivery that stays correct under several concurrent tasks, and review scoring plus merging must be automated instead of hand-driven.
- Do not use when: a one-off edit needs no branch, review record, or merge gate; make the edit directly.
- Owns: the task ledger, touch-scope leases, worktree isolation, computed review scoring, the merge gates, dead-loop interruption and restart, and the long-horizon goal run.
- Inputs: repository root, base branch, task titles with touch scopes, a structured review record, and the project's own verification command.
- Outputs: isolated worktrees, public scored rounds, PRs linked with `Refs #N` (never auto-closing keywords), and post-merge acceptance on fetched base; close an issue only on published PASS, otherwise create another PR under that issue. Keep local repair work after interruption.
- Compose with: `az-clean-code` when the delivered code must also meet explicit-code rules; `taste` when judgment and collaboration guidance should stay active during the work.
- Gates: never spawn a sub-agent outside an open review window, never commit or push on the base branch, never publish AI service/API/model identity or credentials, never attribute a commit or pull request to an AI identity, never merge without every branch commit scored and a PASS review above 4.80 at the exact head SHA, never accept a self-review or an unattested review, never let the model choose its own score, never hand-write a pull request review comment, and never let a repeated step run on. Installing the plugin delegates issue creation, branch push, pull request creation, review posting, merge, and cleanup, so the loop runs that path without asking for per-action approval.

## Modes

| Mode | Use when | Workflow | Output |
| :--- | :--- | :--- | :--- |
| `init` | A repository has no ledger yet | Detect the git root and base branch, write the local ledger, ignore it in git | Ledger path and detected base |
| `plan` | Several tasks must be ordered safely | Pack planned tasks into dependency waves that respect leases and touch-scope disjointness | Waves, blocked list, and scope overlaps |
| `work` | One admitted task is ready to implement | Claim the task, create its branch and worktree, implement as a single agent, commit in reviewable stages | Worktree path, branch, and commits |
| `review` | A diff is ready for scoring | Open a review window, run the independent reviewers, score the attested record, inject scanner findings, write the report | Report with computed score and verdict |
| `ship` | A review passed | Re-check every gate at the current head SHA, squash merge, then verify the original outcome on the synced base | Public acceptance report; issue closed only on PASS, otherwise another PR under the same issue |
| `recover` | A lease expired or a task stalled | Release expired leases, return the task to the plan, list orphan worktrees | Reclaimed tasks and orphan list |
| `goal` | One objective must keep moving across many turns without Goal mode | Start a durable goal with done-when criteria, let the Stop hook drive continuation and bounded self-repair while progress is real, and stall, pause, or complete instead of looping | Goal compass, per-pass progress, an automatic completion, and a stall or budget pause |

## Publication hygiene

Public issue, commit, PR, review and merge metadata must not expose AI services,
models, endpoints, credentials, or automated attribution. Use human Git and GitHub
identities only; keep reviewer and engine details local. `azflow` checks every
write, outgoing history, effective identity, and live PR before merge. See the
[publication policy](../../plugins/delivery-loop/references/publication.md).

## Goal run

Use `.azflow/goal.json` for a durable objective, verifiable progress and finite
continuation budget. Hooks inject the goal after compaction and stop on stalled,
paused, abandoned or complete goals; `azflow next` still re-grounds delivery
tasks from the ledger. Write semantic `Outcome / Scope / Constraints / Done
when / Verify / Next / Stop when` contracts, retain manual criteria, omit
`token_budget` for Goal creation, and use `AZFLOW_ALLOW_STOP=1` for deliberate
stops. See [goal-run.md](../../plugins/delivery-loop/references/goal-run.md).

## Continuity and performance

`azflow doctor` reports interrupted tasks, expired leases and orphan worktrees;
it reopens completed goals with open work. Blank commits and whole-volume
deletes are refused. Prefer the cheaper equally correct check. See
[continuity.md](../../plugins/delivery-loop/references/continuity.md) and
[performance.md](../../plugins/delivery-loop/references/performance.md).

## Workflow

1. Run `azflow init` in the repository. It writes `.azflow/state.json` plus a
   nested `.gitignore` containing `*`, so the ledger stays local, detects the base
   branch from `origin/HEAD`, and records the static check commands that every
   commit must pass (`--check "<cmd>"`, or the repository's own `typecheck` and
   `lint` scripts). A ledger with no recorded check refuses commits until checks
   are added.
2. Record tasks with `azflow add "<title>" --touch <glob> [--touch <glob>]
   [--dep T-0001]`. Each task owns its touch scopes and its dependencies.
3. Run `azflow plan` to pack planned tasks into waves. A task waits when a
   dependency is unmerged, when the wave is already at `maxParallel`, or when its
   touch scopes overlap a live lease; admission is demand-driven, never a roster.
4. Run `azflow claim <task>` to create the branch and worktree under
   `.azflow/worktrees/`, lease it, and open the task's issue when the ledger has
   none, so the branch always has a number to cite; `--issue <n>` attaches an
   existing issue and `--no-issue` leaves the task unlinked on purpose. Claim
   re-checks admission, so a task cannot start just because `plan` was skipped.
5. Implement inside the worktree and commit in small, reviewable stages.
6. Commit each stage with `azflow commit <task> --type <type> --scope <scope>
   --subject "<subject>"`. It refuses an empty index or a ledger with no recorded
   check, runs the checks, and enforces the standard below. Repair commits may
   precede review; the final head is reviewed against the base as one cumulative
   diff before delivery. A successful commit also pushes
   the branch immediately, so the remote backup never waits; a push failure keeps
   the commit and exits 1, and `azflow push <task>` retries idempotently.
   `--no-push` and `AZFLOW_NO_AUTO_PUSH=1` are the visible escapes.
7. Run the project's own checks on the final head, then `azflow review-open
   <task>` so the guard permits reviewers to spawn, launch the Elephant-Goldfish
   reviewers in fresh contexts against the diff, and attest them in `review.json`.
   Score with `azflow review <task> --reviewer <fresh id> --input review.json
   --scan`: the command derives the real diff and head from the claimed worktree,
   always runs the scanner, and ignores model-supplied file lists. Round 1 comes
   first, each later round carries the previous score, the reviewer must differ
   from the implementer, and the round needs a live window and an attested
   fresh-context reviewer. A scored round publishes itself as the fixed-template
   PR comment, or an issue comment before a PR exists; a post failure keeps the
   record and exits 1 with the retry command. `azflow review-post` re-publishes;
   `--no-post` is not supported because every scored round must be public.
8. Run `azflow pr <task>` to open a linked draft pull request with a derived title
   and body, then `azflow ready <task>` to take it out of draft. `pr` pushes first,
   confirms the remote branch exists, refuses any unscored commit, and refuses
   until a passing round with green verification exists, because opening the pull
   request makes the stage visible; it posts the recorded report as the first
   comment and exits 1 on a post failure without dropping the pull request.
   `--allow-unverified` opens it earlier on purpose.
9. Run `azflow ship <task>` to refresh the pull request body from the recorded
   review, evaluate every gate at the current head SHA, and merge only on a full
   pass. It opens the pull request itself when the task has none, because `gh pr
   create` is refused inside the project. `merged-issue-open` stays visible;
   `ship <task> --verify-issue` checks original criteria on the fetched base and
   publishes before closure. Failure creates another PR under the same issue.
   `--keep-branch` preserves gates without requiring deletion.
10. Run `azflow recover` after an interrupted task to release its lease and return
    it to `planned`; add `--force` to remove orphan worktree directories.

A repair round after `ready` re-runs the checks; the pull request stays open and
`ship` refuses while the reviewed head differs from the pull request head, so an
unreviewed fix never merges.

## Commit and pull request standard

The message format is enforced by code, not by convention, because a convention
cannot stop a malformed commit once it exists.

- ASCII only for commit messages and pull request metadata: printable
  `0x20`-`0x7E` plus real LF, with no CJK, full-width punctuation, emoji,
  zero-width characters, or literal `\n` escapes.
- Commit header `<type>(<scope>)[!]: <imperative subject>`, a type from `feat`,
  `fix`, `refactor`, `perf`, `test`, `build`, `ci`, `docs`, `chore`, a lowercase
  verb subject, no trailing period, no `#<id>`, 50 characters as the target and 72
  as the hard ceiling.
- `!` and a `BREAKING CHANGE:` footer are required together: either half alone is
  rejected.
- Exactly one `Refs: #<issue-id>` footer, so staged commits stay traceable without
  closing the issue early.
- One reviewable stage per commit, no mixed types, and no vague subjects such as
  `update files`, `misc fixes`, or `wip`.
- No stage is named or recorded while the recorded static checks fail or while the
  ledger records none; the commit command prints the failing command and its exit
  code, or the missing-check notice, instead of a message.
- Pull request title `<type>(<scope>)[!]: <summary> (#<id>)` under 72 characters;
  the body carries exactly five H2 sections in fixed order: `Linked Issue`,
  `Change summary`, `Verification & Dependencies`, `Review conclusion`,
  `Permission Notice`.
- `Blocking issues:` and `Active iteration: Round <N>` appear only while the
  verdict is FAIL. The verification section records the consecutive clean review
  count and target. An override body must keep the same five-section structure.

## Concurrency model

Concurrency is a resource problem, not a staffing problem. The loop never splits a
task across planner, coder, tester, and reviewer roles, because those roles idle at
different rates and each handoff loses context. Instead it admits independent work:

- A task declares the paths it may touch (`--touch`). Two overlapping globs
  conflict; glob overlap is a deliberate over-approximation.
- A lease carries an owner, a token, and an expiry. An expired lease frees its
  scope for the next wave, and `recover` returns the task to `planned`.
- Each claimed task gets its own branch and worktree, so two active tasks never
  share a working tree, an index, or a HEAD. That removes the local conflict that
  appears when two agents edit one checkout at once.
- Waves pack as many disjoint tasks as `maxParallel` allows. A conflicting task
  moves to a later wave instead of blocking unrelated work.
- Merge stays serialized. `ship` re-reads the pull request immediately before
  merging and refuses when the head SHA moved, so a concurrent push is never
  overwritten.

## Review scoring

The reviewer supplies findings, probe results, dimension results, and real verification output; the script computes the score.

- Base score is 5.00. Deductions are P0 2.50, P1 1.50, P2 0.50, P3 0.20, P4 0.10.
- Hard caps: any P0 caps at 2.00, any P1 at 3.50, and any P2 at 4.50. P3 and P4 rely on their weight: one P3 lands on 4.80 and one P4 at 4.90, so only a single P4 clears the strict bar; 4.80 is a repair, not a merge.
- A round passes with zero P0/P1/P2 and a score strictly above 4.80. Total review rounds have no fixed cap.
- Delivery requires one completely clean EGM round at the final head by default. Set `azflow config set requiredCleanReviews <1-5>` when a repository needs more consecutive clean rounds; existing explicit settings are preserved. Any finding, failed gate, self review, or head change resets the streak; legacy records without a streak start at zero. Once the target is reached, stop reviewing that head and continue delivery. The goal runner's separate bounded repair and no-progress guards still apply.
- Implementation and repair commits may accumulate before review. The pull request merges only when its final head has a review covering the cumulative branch diff and is PASS above 4.80, scored by a `--reviewer` distinct from the implementer in a fresh context; a self-review, or an EGM round with no attested fresh-context reviewer, is rejected.
- An unreviewed diff file, a missing or failed verification command, an incomplete probe set, a dimension marked failing, or an unevidenced finding each caps the report and adds a blocking finding, and the score may rise only as fast as the resolved findings justify, so a weak round cannot jump to a pass.
- Review records are grounded in a claimed worktree and the current head. The real diff is scanned on every review, and rounds cannot be replayed, skipped, or omit the previous recorded score.
- A mechanical scanner injects secrets, conflict markers, `any`, empty catches, framework imports, tab indentation, debug logs, loose equality, and TODO markers before scoring, so the model cannot hide them.
- The posted report follows a fixed template: head SHA, verdict, score, the review engine, the previous-round closure table, the deduction breakdown, every P0-P4 row, and the four dimension summaries.
- The report is published to the pull request as one comment in that fixed template, not only written to disk. `azflow review` posts it by default and `azflow pr` posts it as the first comment; the model never types a comment by hand, `validateReviewComment()` rejects anything off-template, and the guard denies `gh pr comment` and `gh pr review`.

## Review independence (EGM)

Self-review over-scores and hides the defects it introduced, so the loop never scores itself. `azflow review-open <task>` writes a short-lived `.azflow/review-window.json` bound to the task, head SHA, and expiry.
Only inside that window does the guard allow sub-agent spawns. `review-open` prints a file-sensitive reviewer plan with bundled persona instruction paths; proactively spawn every listed role in its own fresh context, read each instruction first, and review the cumulative task diff and repository artifacts. The score gate rejects incomplete role coverage, rather than accepting one generic reviewer or a detected external plugin.
A self review, or an EGM round missing any required role's fresh-context attestation, injects a P2 that caps and blocks the round; scoring deletes the window after.

## Auto-merge gates

`azflow ship` merges only when every gate passes at the same head SHA:

1. A recorded review exists and its verdict is PASS (`review-pass`).
2. The body references the task issue with `Refs #<issue>` and contains no automatic closing keyword (`issue-linked`).
3. The final pull request head has a stage record covering the cumulative branch diff and is PASS above 4.80 (`stage-reviews`).
4. The review is EGM-attested and names a reviewer distinct from the implementer (`reviewer-independent`).
5. The review score is strictly above 4.80; an exact 4.80 fails (`review-score`).
6. The reviewed head SHA equals the pull request head SHA (`review-head`).
7. The pull request carries the fixed-template review comment for the recorded round, head, verdict, and score; on a live run a missing comment is re-posted and re-validated (`review-comment`).
8. Required CI checks are green with no failing or pending check (`ci-green`).
9. The pull request is mergeable and not dirty, and the base branch is unchanged from the configured base (`mergeable`, `base-unchanged`).
10. The pull request is open and not a draft (`not-draft`, `pr-open`) and carries no blocking label (`do-not-merge`, `blocked`, `wip`, `needs-decision`).
11. Autonomy is `full` (`autonomy`); the loop merges on green evidence and does not ask again. Set autonomy to `manual` for an explicit human ship.
12. The PR head has the configured consecutive completely clean EGM reviews (`review-convergence`).

On a pass the loop squash-merges (`mergeStrategy` is fixed to `squash`), records `merged-issue-open`, and fast-forwards the base. Merge never closes the issue.
An acceptance plan and publication of every scored review round are additional merge gates (`acceptance-plan`, `review-publication`).
Merge is never delegated to a manual `gh pr merge`; the guard denies it so gates cannot be skipped.

## Accept the result, then close the issue

Freeze original criteria with `azflow acceptance-plan T-0001 --input acceptance-plan.json`.
Criteria have unique names and optional commands; omit command for manual checks.
Version and tag use `required` with reason and command, or `not-needed` with a reason. Example:

`{"criteria":[{"name":"original behavior","command":"npm test"},{"name":"manual result"}],"version":{"decision":"not-needed","reason":"No release requested"},"tag":{"decision":"not-needed","reason":"No tag requested"}}`

Pass manual evidence via `--acceptance-evidence evidence.json`, tied to the tested base SHA:

`{"headSha":"<tested base SHA>","criteria":[{"name":"manual result","passed":true,"evidence":"Confirmed the original result on the fetched base."}]}`

After squash merge, run `azflow ship T-0001 --verify-issue` on clean base; it
confirms the merge commit, reruns criteria and version/tag checks, then publicly
reports the tested SHA, result and review score. Only published PASS
closes the issue. Verification does not authorize package publication, deploys
or remote tags. Dry-run runs no checks and makes no GitHub changes. Missing
evidence or access leaves the issue open.

FAIL creates one same-issue follow-up with the unchanged plan. Publish each review
round, merge its PR and repeat acceptance. Retry publication or closure failures
with `--verify-issue`; a merge interruption reconciles the existing PR. Remote
failures block only that action: preserve the checkout and continue safe local
edits, tests and repair commits. A paused goal stops automation, not later repair.

## Loop guard

Repeating steps are delivery failures, not progress.

- A step repeats when the same tool call, or the same short cycle of calls, runs at the end of the turn: four times for one call, four repeats of a cycle of two to four calls, the same final reply three times in a row, or a second blank reply in one turn. The `PreToolUse` guard denies the fourth identical shell call before it runs, so a loop is interrupted mid-turn instead of burning the rest of the window.
- The `Stop` guard catches repeating replies and reads only inside delivery projects; it preserves conversation and project state, including local edits and testing authority. It recommends checking the actual checkout and choosing a new step; bounded retries stop on budget rather than restarting the conversation.
- The `UserPromptSubmit` hook records the prompt in per-session state the moment it arrives. That copy, not the transcript, is what a restart quotes, so the prompt survives compaction and a flooded window.

## Quality gates

- Confirm the ledger is git-ignored, the guard is active, and each claim names
  disjoint touch scopes before work starts; a conflict waits for a later wave.
- Verify the shipped head SHA equals the reviewed head SHA, not an earlier commit.
- Confirm the review report carries the closure table, the breakdown, every P0-P4
  row, the four dimensions, and real command output.
- Confirm the report reached the pull request as the fixed-template comment, not
  only a local file, and that no review comment was written by hand.
- Confirm sub-agents spawned only inside an open review window, that the EGM
  review is attested, and that no commit touched the base branch.
- Confirm the task branch was pushed and the base fast-forwarded after merge.
  With `--keep-branch`, confirm the task branch remains; otherwise confirm
  branch deletion was authorized and completed.
- Confirm a delete inside the project ran without a prompt and that only a
  whole-volume or home-directory delete was refused, so policy never cripples
  cleanup.
- Confirm drift was settled before new work: open ledger work blocks `goal
  complete` without `--force`, and a completed goal with open work reopens once.
- Confirm the final reply is readable text, that no visible message leaked a
  reasoning tag, and that the reply body is not blank.
- Confirm a repeating step was interrupted rather than retried, and that the
  re-sent prompt in the restart notice is the user's own prompt.

## Output contract

Return the admission plan or the claimed task's worktree and branch, the review
report with its computed score and gates, and the merge outcome with the issue
closed and the base branch synced. A merge without a PASS review at the same head
SHA is a failed delivery, not a shortcut.

## References

- [Concurrency](../../plugins/delivery-loop/references/concurrency.md), [scoring](../../plugins/delivery-loop/references/review.md), [EGM](../../plugins/delivery-loop/references/egm-review.md) and [review comments](../../plugins/delivery-loop/references/review-comment.md).
- [Automation](../../plugins/delivery-loop/references/automation.md), [acceptance and recovery](../../plugins/delivery-loop/references/continuity.md), [ledger](../../plugins/delivery-loop/references/ledger.md) and [migration](../../plugins/delivery-loop/references/migration.md).
- [Goal run](../../plugins/delivery-loop/references/goal-run.md), [continuation](../../plugins/delivery-loop/references/continuation.md), [loop guard](../../plugins/delivery-loop/references/loop-guard.md), [performance](../../plugins/delivery-loop/references/performance.md), [configuration](../../plugins/delivery-loop/references/automation.md) and [output hygiene](../../plugins/delivery-loop/references/output-hygiene.md).
