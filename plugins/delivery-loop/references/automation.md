# Automation and guard

The loop automates the issue-to-merge path end to end. Installing the plugin is the
delegation: the user hands over issue creation, branch push, pull request
creation, review posting, merge, and branch cleanup as one standing grant. The
agent runs that path without asking for per-action permission, and the guard
enforces the boundary that keeps the loop honest rather than the boundary that
returns decisions to the user.

The grant covers actions inside the loop. It does not cover deleting unrelated
work, rewriting history, or changing a repository that has no ledger: those are
outside the loop, and the plugin never touches them.

## Tool priority

Use the most specific tool that already covers the action, and fall back only when
it fails:

1. Mounted plugins and MCP tools for the domain (repository, search, documents).
2. Dedicated file read and patch tools, routing large payloads through a context
   reducer when one is mounted.
3. The shell, for what no mounted tool can do.

Never reach for `curl`, `wget`, `Invoke-WebRequest`, `gh api`, or a scraping script
when a mounted tool covers the same call, and never state a live fact (release
version, repository state, API shape) from memory when a lookup tool exists. Which
concrete routers are mounted differs per machine and session, so the plugin states
the precedence and the repository names its own tools.

## Command surface

| Command | Effect |
| :--- | :--- |
| `azflow init` | Detect the base branch, record the static check commands, write the local ledger, ignore it in git. |
| `azflow add` | Record a task, its touch scopes, dependencies, and issue id. |
| `azflow issue` | Create the issue from a deterministic body, or `--body`/`--body-file`. |
| `azflow commit` | Run the recorded static checks, validate a Conventional Commit message against the staged stage, commit it, then push the task branch automatically. Refuses to add a stage until the current head has a stage record. |
| `azflow push` | Push the task branch after a commit whose upload failed, or when automatic pushes were turned off. Never moves a commit, so a rejected push only needs a retry. |
| `azflow pr` | Push the task branch, open the pull request as a draft with a derived title and a five-section body, linked to the issue, and publish the recorded review as the first comment. Requires a review of the final head's cumulative branch diff. |
| `azflow ready` | Mark the pull request ready for review after local checks pass. |
| `azflow plan` | Print admission waves, blocked tasks, and scope overlaps. |
| `azflow claim` | Create the branch and worktree, then issue a lease. |
| `azflow status` | Show tasks, leases, reviews, and scores. |
| `azflow review-open` | Open a short-lived review window with file-sensitive bundled EGM roles; the review gate requires a fresh-context attestation for each role. See [egm-review.md](egm-review.md). |
| `azflow review` | Require a claimed worktree, an open review window, and an EGM attestation from a fresh `--reviewer` that is not the implementer; scan the real diff, enforce sequential rounds, score the stage, write the report, publish every scored round to the PR or linked issue, and delete the window. `--no-post` is rejected. |
| `azflow review-post` | Re-publish a recorded review round from disk after a post failure. Validates the stored report against the template before posting. See [review-comment.md](review-comment.md). |
| `azflow ship` | Restore `Refs #<issue>` when it drifted, open a missing PR (ready, never a draft), verify every merge gate, squash merge and sync base. Leave the issue open. `--verify-issue` verifies original criteria on the clean fetched base and publishes acceptance before closing; failure creates another task/PR under the same issue. A dry run never closes an issue. |
| `azflow recover` | Release expired leases and list orphan worktrees. |
| `azflow doctor` | Check node, git, gh auth, ledger, current branch, bundled EGM review roles, and that every active branch has a linked issue. |
| `azflow goal` | Drive one long-horizon objective across turns without Goal mode. See [goal-run.md](goal-run.md). |

Every command accepts `--project <path>` and most accept `--json` for scripting.

`AZFLOW_GH` overrides the `gh` binary, either with another executable or with an
interpreter and a script path. The end-to-end test uses it to run the whole flow
against a local remote.

## Automatic issue and pull request

The agent runs this path without asking for permission at any step:

1. Runs `azflow claim <task>`, which creates the branch and worktree and also
   opens the task's issue when the ledger has none. The issue body is generated
   from the task, so no prompt or hand-written template is needed; `--issue <n>`
   attaches an existing tracker issue and `--no-issue` leaves the task unlinked on
   purpose. The issue exists before the first commit because every commit footer
   cites it, and `azflow pr` and `azflow ship` open one too if a repair run
   reached them with no issue, so a pull request is never left closing nothing.
2. Commits in small stages through `azflow commit <task>
   --type <type> --scope <scope> --subject "<subject>"`, one reviewable stage per
   commit. The command refuses an empty index, refuses a ledger that records no
   static check, runs the recorded checks on the worktree, refuses a message that
   breaks the standard below, and commits through stdin so the body keeps LF
   endings. Implementation and repair commits may accumulate before review;
   the final head must have a passing review covering the cumulative branch diff.
   A successful commit then pushes the task branch on its own, so the shared
   record backs up each stage without waiting for a separate instruction to
   upload. A rejected push keeps the local commit and exits 1 with the retry
   command; `azflow push <task>` resends the same commit. `--no-push` or
   `AZFLOW_NO_AUTO_PUSH=1` turns the automatic upload off for an offline run.
3. Runs targeted code checks and a startup check before anything leaves the
   worktree, so the recorded result is green rather than hopeful. Run each relevant
   check once after the final change; do not repeatedly automate interactive user
   flows that need human judgment. Keep reusable regression tests, and make test
   fixtures remove their temporary files even when an assertion fails. Register
   disposable scripts, screenshots, logs, and test output with the session's
   temporary-file manifest before creating them; remove them after their last
   use, including on failure. Keep one-off verification scripts out of commits.
   A code check, a successful startup, and no startup errors finish development
   verification; leave subjective interaction and usability checks to humans.
   Commit the
   last stage first: a review scores the head that exists at review time, so a stage
   committed after it makes its own green run stale.
4. Runs `azflow review-open <task>` so the guard permits the reviewers to spawn,
   then launches the Elephant-Goldfish reviewers in fresh contexts
   (`fork_context: false`) against the diff. It then runs
   `azflow review <task> --input <review.json> --reviewer <fresh id> --scan` with
   `engine: "egm"` and one attestation per reviewer. The review derives the changed
   files and head from the claimed worktree, runs the scanner unconditionally,
   requires round 1 followed by one-step rounds that carry the prior score, and
    rejects a self review or a round without complete fresh-context attestations
    for every planned EGM role, including each role's instruction file and a
    changed file. When
   the task already has a pull request, the round is published as the fixed report
   comment (see [review-comment.md](review-comment.md)); before a PR exists the
   linked issue receives every scored round. `--no-post` is rejected.
5. Runs `azflow pr <task>`. It pushes the task branch, then opens the pull request
   as a draft, linked with `Refs #<issue>`, with a title and body derived from
   the branch commits and the recorded review, and publishes the recorded report
   as the first comment. `azflow pr` refuses a branch with no commit ahead of base,
   refuses any branch commit without a stage record, and refuses to open until a
   passing review round with a green verification is on record. A post failure
   keeps the pull request and exits 1 rather than dropping the review silently.

Opening the pull request means "this stage is ready to be read", so the checks run
first and the review is on record before it exists. The draft flag is not a reason
to skip them; it only keeps merge off until `ready`. `--allow-unverified` is the
escape for a pull request wanted earlier, and the draft then carries the review's
own gaps as blocking issues.
6. Runs `azflow ready <task>` to take the pull request out of draft.
7. Repairs if needed until the head scores strictly above 4.80: run the checks,
   commit the fix (which pushes the branch), then `azflow review-open <task>`
   again for the new head, run the reviewers in fresh contexts, and score the next
   round with a new `--reviewer <fresh id>` plus `--input <review.json> --scan`,
   then `azflow ready <task>`. Each repair is scored on its own stage and posts its
   own report comment, and `ship` still compares the reviewed head with the pull
   request head, so a fix without a new round does not merge.
8. Runs `azflow ship <task>` once the head passes. Ship opens the pull request
   itself when the task has none, so a forgotten `azflow pr` cannot stall the last
   step while `gh pr create` is refused inside the project; the same review,
   scoring, and body rules apply. Merge leaves the task `merged-issue-open`; run
   `azflow ship <task> --verify-issue` separately to test the original criteria on
   the fetched base. It closes the issue only after published PASS; failure keeps
   it open and creates a follow-up PR under that issue.

The pull request is opened by `gh` from the worktree, never from the base branch.
Only a live `ship` opens a missing one: `--dry-run` reports the gap and exits 1
because the gates need the real pull request.

## Public metadata and contributor attribution

Issue and pull request titles and bodies, labels, comments, commit messages,
recorded commit identities, and merge metadata are public records. Keep them free
of AI provider/product/model identities, API endpoints and configuration, keys or
tokens, proxy details, and statements that identify automated authorship or
review. Do not put an AI or bot identity in Git author/committer settings, a
`Co-authored-by`/`Signed-off-by` trailer, or the authenticated GitHub account.
This also prevents AI identities from being attributed through the GitHub
Contributors view.

Every `azflow` write validates its outgoing text before invoking `gh` or `git`.
Commit creation checks the effective author and committer; push retries audit all
commits between the configured base and branch head. Pull request creation and
editing, ready transitions, comments, issue operations, and merge require a human
GitHub user account. Before a merge, the loop re-reads the pull request and its
author, validates its visible metadata, audits the branch history again, and
matches the exact reviewed head. The merge uses the checked title and body so a
squash commit cannot introduce unreviewed attribution text. A failed check stops
before the corresponding remote write and reports a generic reason without
printing the rejected value.

These checks are fail-closed. Fix the local metadata or effective account and
retry through `azflow`; do not bypass the gate with direct GitHub writes. Review
engine and reviewer identities remain in local records and do not appear in the
public review report. The guard continues to block manual issue/PR creation,
merging, and free-form PR comments inside an initialized delivery project.
See [publication policy](publication.md) for the full coverage map.

## Commit standard

`azflow commit` owns the message format, so a commit cannot drift from the
repository contract. The same rules apply when a message is passed explicitly.

- ASCII only: printable `0x20`-`0x7E` plus real LF. No CJK, full-width
  punctuation, emoji, zero-width characters, and no literal `\n` or `\r\n`.
- Header shape: `<type>(<scope>)[!]: <imperative subject>`. Allowed types are
  `feat`, `fix`, `refactor`, `perf`, `test`, `build`, `ci`, `docs`, `chore`.
  The subject starts with a lowercase verb, carries no trailing period, and never
  contains `#<id>`; the issue lives in the footer, not the header.
- Header length: 50 characters is the target, 72 is the hard ceiling. Body lines
  stay at or under 72 characters.
- Breaking changes pair the marker with the footer: a `!` before the colon
  requires a `BREAKING CHANGE:` line, and a `BREAKING CHANGE:` line requires the
  `!`. One without the other is rejected.
- Footer: exactly one `Refs: #<issue-id>` matching the task issue. Using `Refs`
  instead of `Closes` keeps multi-stage commits from closing the issue before the
  pull request merges.
- Atomicity: one reviewable stage per commit, no mixed types, and no vague
  wording such as `update files`, `misc fixes`, or `wip`.
- Precondition: an empty index, a failing static check, or an undeclared contract
  break means no message is produced and no commit is created.
- Static checks: `azflow init` records the commands to run before every commit.
  `--check "<cmd>"` (repeatable) sets them explicitly; otherwise a repository that
  names `typecheck` or `lint` in `package.json` gets `npm run typecheck` and
  `npm run lint` automatically. Add syntax or build commands to the same list when
  the project needs them. A ledger that records no check at all refuses every
  commit, because an empty list is not evidence of a green tree. `--skip-check` is
  the explicit, visible escape for a stage that cannot run them, such as a
  docs-only change in a repository whose checks need a native toolchain.

## Pull request standard

`azflow pr` derives the title from the earliest commit on the branch, because that
commit already passed the commit standard. An explicit `--title` is validated
against the same rules, and a `--body` or `--body-file` override must keep the
required structure.

- ASCII only, with real multi-line newlines.
- Title: `<type>(<scope>)[!]: <concise imperative summary> (#<id>)`, under 72
  characters, lowercase type and summary, no trailing period.
- Body: exactly these five H2 sections, in this order, with no extra headings:
  `Linked Issue`, `Change summary`, `Verification & Dependencies`,
  `Review conclusion`, `Permission Notice`.
- `Change summary` lists the real commits with short hashes and states the
  behavioral guarantees; `Verification & Dependencies` records the exact commands
  run, the runtime assertions, and any unverified external fact;
  `Review conclusion` carries the four dimensions and the verdict.
- `Blocking issues:` and `Active iteration: Round <N>` appear only while the
  verdict is FAIL. The verification section records the consecutive clean review
  count and target; total rounds have no fixed cap.
- `Permission Notice` states that the agent completed development and automated
  review under the install-time grant, and that the merge itself is performed by
  the loop after every gate passes. It does not hand the merge back to the user.
- The recorded review is published on the pull request as the fixed report
  comment when the pull request opens and on every later round, so the review is
  part of the shared record rather than a local file. See
  [review-comment.md](review-comment.md).
- `azflow ship` refreshes the body from the recorded review before merging, so the
  merged pull request describes the review that actually passed.

## Merge gates

`azflow ship` refuses unless all of these hold at the same head SHA:

- Review verdict is PASS.
- The pull request body carries `Refs #<issue>` for the task issue (`issue-linked`), with no automatic closing keywords in the title, body or branch commits.
- The final pull request head has a stage record covering the cumulative branch
  diff and is PASS with a score strictly above 4.80 (`stage-reviews`).
- The review is EGM-attested and names a reviewer that differs from the
  implementer (`reviewer-independent`).
- Review score is strictly above the threshold; an exact 4.80 fails
  (`review-score`).
- Reviewed head equals the pull request head (`review-head`).
- The pull request carries the recorded review as the fixed report comment, for
  the same round, head, task, verdict, and score (`review-comment`). The gate
  reads the real comment list, not the local report file. A live `ship` re-posts a
  missing report and re-validates; a dry run reports the gap without posting. See
  [review-comment.md](review-comment.md).
- CI is green, with no failing or pending check.
- `mergeable` is `MERGEABLE` and the state is not dirty.
- The base branch equals the configured base.
- No blocking label is present.
- The pull request is not a draft.
- Autonomy is `full`.

A failing gate exits with code 2, and it does so under `--dry-run` too: a preflight
reports the same non-zero status, so CI cannot read a clean dry-run exit as a
mergeable pull request.

The merge is always a squash merge (`mergeStrategy` is fixed to `squash`):
`merge` and `rebase` are refused because they leave a chain of intermediate
commits that is hard to read. Merge is not issue acceptance: the task remains
`merged-issue-open`. Run `azflow ship <task> --verify-issue` on the clean fetched
base to evaluate the frozen original criteria, manual evidence and version/tag
decisions, then publish the report. Only PASS and confirmed remote closure move
the task to `merged`. FAIL keeps the issue open and creates a single follow-up
for another PR under that issue. Publication and closure failures retain the
record for retry, without revoking local editing or testing. See the
[acceptance contract](../../../skills/modules/delivery-loop.md#accept-the-result-then-close-the-issue).
After a clean merge `ship` fetches and fast-forwards the base branch, so the next
task starts from the merged head.

## Push and cleanup

The loop owns the branch lifecycle end to end, so it never asks the user whether
to push or whether to tidy up.

- The upload is automatic and eager. `azflow commit` pushes the task branch as
  soon as it records a stage, so every commit is backed up on the remote even when
  no pull request exists yet, and `azflow pr` pushes again before it opens the
  pull request. The user never has to ask the loop to upload work, and a branch is
  never left only local after a commit.
- A rejected push does not undo the commit. The commit stays recorded locally and
  the command exits 1 with `azflow push <task>` as the retry, so a network fault
  costs a retry, not the work. `--no-push` and `AZFLOW_NO_AUTO_PUSH=1` are the
  visible opt-outs for a deliberately offline run.
- After `azflow ship` records a successful merge, it removes the task worktree
  (including ignored dependencies and generated outputs), task-specific review
  reports and windows, and the task branch locally and remotely. It verifies the
  pull request is merged and that each branch head still matches the merged head;
  it never sweeps unrelated branches or unmerged work. Before reporting success,
  cleanup re-reads the task-owned paths and confirms the worktree, matching review
  reports, and matching review window are gone. It removes empty shared artifact
  directories and safely removes recognized atomic-write temp files only when
  stale and not protected by their writer lock.
- If cleanup fails, the ledger keeps `cleanupPending` and the error, and
  `azflow next` points to `azflow cleanup <task>` for a safe retry. The merged
  task is not reported complete until the final residue check passes; any remaining
  artifact path is recorded in the task notes with the retry command. `--keep-branch`
  preserves the branch but still removes and verifies other task artifacts; the
  branch stays recorded so a later explicit `azflow cleanup <task>` can remove it.
- `azflow goal complete` and `azflow goal abandon` remove the local goal file and
  release its lock when no ledger tasks remain open. If open tasks remain (including
  after `--force`), the terminal goal file is retained so the outstanding work is
  still visible; the goal lock is always released.
- Recovery is a different path: `azflow recover` never deletes a branch, because
  an interrupted task may still be resumed. Only a successful merge authorizes
  deleting the task's own branch.

## Guard

The PreToolUse hook activates only where `.azflow/state.json` exists, so installing
the plugin cannot change an unrelated repository.

The guard exists to stop a bypass of the gates, not to collect approval. A denial
means "this action would skip review or contaminate the base branch", never "ask
the user whether to continue".

It denies:

- `gh pr merge`, which would bypass the gates.
- `gh pr create` and `gh issue create` inside a delivery project, so the linked
  issue and pull request are only made by `azflow`. `AZFLOW_ALLOW_GH_CREATE=1` is
  the visible escape when a hand-made pull request is genuinely wanted.
- `gh pr comment` and `gh pr review`, so a hand-written comment cannot stand in
  for the fixed review report. `gh issue comment` and `gh pr view` stay available.
  `AZFLOW_ALLOW_MANUAL_PR_COMMENT=1` is the visible escape for a separate note; it
  does not relax the `review-comment` gate.
- `git commit` and `git push` while on the base branch.
- `git push` whose refspec targets the base branch or `origin`.
- Any sub-agent spawn tool (`Task`, `Agent`, `spawn_agent`, and variants), except
  while a review window opened by `azflow review-open` is live for the current
  head. The window is the only sanctioned path; every other spawn is denied.

The branch a call is judged against is the branch it really targets: the guard
resolves `git -C <dir>` and a leading `cd <dir> && git`, and it caches the branch
per directory. A push with an explicit `src:dst` refspec is checked on `dst`, so a
worktree push is allowed even while the session sits on the base branch, and a
`git -C <worktree> push origin main` is caught instead of slipping past.

Shell detection matches the tool family, not one name: `Bash`, `shell`,
`exec_command`, `run_command`, `Terminal`, and `PowerShell` all count, and a
`functions.*` or `mcp__*__` prefix is stripped before matching. A harness that
renames its shell tool still gets the same protection.

Escape hatches exist for legitimate exceptions:

| Variable | Effect |
| :--- | :--- |
| `AZFLOW_ALLOW_BASE_WRITES=1` | Permit base-branch commit and push. |
| `AZFLOW_ALLOW_MANUAL_MERGE=1` | Permit `gh pr merge`. |
| `AZFLOW_ALLOW_MANUAL_PR_COMMENT=1` | Permit a hand-written `gh pr comment` or `gh pr review`. |
| `AZFLOW_ALLOW_SUBAGENTS=1` | Permit a sub-agent spawn. |

The review window is the normal path for an EGM review and does not need the
override. The override stays for a deliberate, non-review spawn; it is not a
shortcut around the attestation, which `azflow review` still checks.

The guard fails open. A malformed event or a crashed check allows the tool, because
a guard bug must never block unrelated work. The gates in `ship` are the real
enforcement; the hook is a fast, early stop.

## When a block is not ours

A denial whose reason names no azflow rule did not come from this plugin: the guard
only acts where `.azflow/state.json` resolves from the working directory, and it
always names the rule it refused. Read the event's
`hookSpecificOutput.permissionDecisionReason` before changing anything.

Two external patterns have been observed blocking ordinary work:

- A context-compaction plugin that denies the tool literally named `Bash` and
  redirects the model to its own `mcp__*` execute tool. The same session is
  unaffected where the shell tool is called `exec_command`, so the block appears
  and disappears by surface rather than by command.
- A prompt-steering plugin with a PreToolUse matcher of `*` and no
  `permissionDecision` field. It adds context on every call and denies nothing.

Disable the suspect plugin, re-run the identical command, and compare. The merge
gates live in `azflow` itself, so disabling every hook never weakens them.

## Autonomy

`autonomy: "full"` is the default and enables auto-merge. `autonomy: "manual"`
makes `ship` fail its autonomy gate, which turns auto-merge into a human decision
without changing anything else. Set it in `azflow init --autonomy manual`.

## Configuration

`azflow config` reads and writes the ledger configuration, so a value changes
under the same lock as every other ledger write instead of a hand edit of
`.azflow/state.json`.

- `azflow config show [--json]` prints the whole configuration.
- `azflow config keys` prints the editable keys.
- `azflow config set <key> <value>` validates the value, then stores it. A bad
  value is refused and nothing is written.

Editable keys are `autonomy`, `maxParallel`, `reviewThreshold`,
`reviewEngine`, `requiredCleanReviews`, `leaseTtlMinutes`, `checks`, and `allowFrameworks`. `base` and
`remote` are not editable: they change what git means rather than how the loop
behaves, so they stay in `azflow init`. Lists (`checks`, `allowFrameworks`) are
comma-separated on the command line.

`mergeStrategy` accepts only `squash`. It stays a configuration key so an
existing ledger keeps validating, but `azflow config set mergeStrategy merge`
or `rebase` is refused.

`requiredCleanReviews` defaults to 1 and accepts integers from 1 through 5 for
additional consecutive reviews. Existing explicit settings are preserved.
Only completely clean EGM rounds at the same head
count. A finding, failed gate, self review, or changed head resets the streak.
After convergence, review commands stop and `next` advances to delivery; `ship`
checks the streak against the PR head.

## Long-horizon goal run

One objective can outlast a single turn or a single context window. zflow goal
drives that run without Codex Goal mode: it keeps the objective, the done-when
criteria, and the next step in .azflow/goal.json, and the Stop hook blocks a
clean stop while the goal is active and work remains. The block reason is the
whole compass re-injected from disk, so a compacted session is re-grounded in the
goal rather than a faded memory of it, and a SessionStart hook injects the same
compass when a session opens or resumes.

Progress is measured from verifiable repository and delivery-ledger state - the
base HEAD and working tree, every live worktree, delivery-state task fields, and
review report content - never from the model saying it advanced. Goal notes,
next-step rewrites, lease renewals, task notes, timestamps, and identical review
rewrites do not move the marker. A run that keeps talking but never changes state
stalls itself, including when the marker is unreadable, and a pass budget pauses
the run before it can spin. Pending waits and transient retries share a finite
recovery allowance (`WAIT_BUDGET_FACTOR` (3) times `maxNoProgress`, twelve by
default; transient retries additionally capped at `MAX_TRANSIENT_RETRIES`, three)
that only verified state progress replenishes. A non-active goal is never revived
by the ledger fallback, and `AZFLOW_ALLOW_STOP=1` ends the turn immediately.
These guards run after the loop guard, so a dead or repeated reply is corrected
first. A goal needs no ledger and a ledger needs no goal; when both exist the
next step is read from the ledger. Nothing activates unless an active
.azflow/goal.json resolves from the working directory, so the plugin never
changes a repository that never started a goal. See [goal-run.md](goal-run.md) for
the state file, the continuation rules, and the full command set.
