# Engineering workflow

Engineering includes decision notes and automatic native Codex goal selection.
Read this workflow before choosing a specialist contract. It applies without a
manual skill invocation or a manual request to enter Goal mode.

## GitHub and contributor identity

Use `gh` CLI for GitHub reads/writes and `gh api` for API endpoints. Use `git`
for repository transport. GitHub MCP/connectors, browser automation, direct HTTP
clients, and custom API scripts are not alternative transports. A missing CLI
or authentication failure is a blocker to report, not a reason to switch tools.

Never add automated signatures, generated-by footers, AI co-author trailers,
or automated author/committer identities. Human credit and required third-party
license notices remain intact. The [GitHub policy](github-policy.md) describes
tool enforcement, Git hooks, installation, and verification.

## Automatic goal selection

At the start of each engineering request, assess the actual work, not its word
count or the presence of the word "goal". Reassess if inspection reveals a much
larger task. Use a goal for an outcome with several dependent implementation,
verification, and delivery stages, a migration spanning contracts, a long
investigation with repair, or work likely to cross turns or context windows.
Skip goals for explanations, read-only spot checks, mechanical edits, and a
small fix with a short verification path. Several files alone do not imply a goal.

When a goal is warranted, act directly rather than asking whether to enable it:

1. Call the native `get_goal` tool. Reuse an active goal for the same outcome.
   Never overwrite an unrelated unfinished goal or silently resume a paused one.
2. If no unfinished goal exists, call native `create_goal` with the concrete
   requested outcome and verifiable completion conditions in its objective.
   Send only `{"objective":"<goal contract>"}`, including for a second task
   after completing the first. Do not copy budget fields from tool results
   or an earlier Goal.
3. Keep working toward that outcome. Use native `update_goal` only with the
   statuses and evidence its current tool contract permits. Mark complete only
   after every required result, including authorized delivery, is verified.
4. Honor the user's stop, pause, cancellation, scope changes, and tool limits.
   Delegated agents contribute to the parent's outcome; they do not create
   competing goals. An opt-out disables new automatic goals, not user control
   of an existing one.

This is a standing automatic-selection instruction, not extra authority over
tools. Higher-priority host rules still win. If the native goal tools are absent
or their contract does not permit activation, continue with an ordinary plan and
state that limitation when it affects continuity. Never present an azflow goal
file, an injected reminder, or a proposed tool call as native Goal mode.

`AZSKILLS_AUTO_GOAL=0` disables automatic-selection steering. Explicit user
instructions not to use goals also take precedence. There is no regex-only
classifier: the agent decides from the task and observed repository scope.

The default is no plugin-set token limit: omit `token_budget`, not a numeric
sentinel (`0` or `1`), `null`, `"unlimited"`, or a local `.azflow` pass budget.
When the host runs the trusted PreToolUse hook and honors input rewrites, the
hook strips any supplied `token_budget` from native Goal creation, including
an explicit value. The plugin does not change local stall limits or any host
limits. Check `tokenBudget` in the successful tool result. If a budget still
appears, report it and do not keep creating replacement goals. Check that the
updated hooks are trusted and active in `/hooks`. If the objective-only call
still produces a limit, inspect `[goals].max_goal_token_budget`; only the user
can change a host-injected default.

### Compile informal requests into an executable goal

Keep automatic goal writing. Before calling `create_goal`, translate the request
semantically against the repository into this concise contract, in the user's
language (labels may be translated):

```text
Outcome: <imperative action + component + observable result>;
Scope: <owned paths and non-goals>;
Constraints: <compatibility, safety, authorization>;
Done when: <observable acceptance criteria>;
Verify: <exact commands/artifacts and expected results>;
Next: <smallest executable step>;
Stop when: <complete, user stop, external blocker, or bounded no-progress budget>.
```

Use the combination as the native goal objective, not an additional goal or a
second planning system. For a local `azflow goal`, map Outcome to `objective`,
each acceptance condition to `--done-when`, and Next to `--next-step`; retain
scope, constraints, and verification requirements in the objective/criteria.
Name the failing behavior and regression assertion for repairs, or the observable
capability and integration check for features. Inspect scripts before naming
verification commands. Leave unknown facts explicit; never invent IDs, commands,
requirements, or successful results. Do not replace a behavioral assertion with
the weaker claim that a file exists. Unparseable local criteria stay manual and
require evidence; professional wording alone does not make them executable.

Take the shortest verified implementation path, then run focused checks before
broader checks. Avoid expanding a small repair into speculative phases. Notes,
reworded goals, next-step edits, and repeated successful tests without a state
transition are not repository progress. When the local goal stalls, give the
blocker and stop; do not auto-resume, replace, reopen, or extend it to evade the
budget. Local Stop budgets are enforced by delivery-loop; native goal lifecycle
and usage limits remain controlled by the host, not by the local goal file.

## Default delivery and result acceptance

For authorized repository implementation, use the issue-to-merge route without
waiting for the user to request an issue, branch, PR or version assessment.
Read-only, review-only and explicit local-only requests retain their scope.
Initialize or resume the delivery ledger, declare the original acceptance
criteria, and assess version/tag needs before implementing. Explain a deliberate
no-version/no-tag decision rather than omitting the assessment. Publishing
packages, deploying and creating remote tags still require authorization.

Follow [delivery-loop](../../../skills/modules/delivery-loop.md) for executable
gates and acceptance input. Use `Refs #N`, not an auto-closing keyword. Publish
each scored review round with findings and verification evidence on the PR or,
before it exists, the issue. Squash merge advances the work to acceptance; it
does not resolve the issue. Check the original result on the fetched merged
base, publish the acceptance report, and close only after it passes. Otherwise
continue with further PRs under the same issue and unchanged criteria.

Remote failures, stale leases, paused goals and loop interruptions preserve
successful local work and local repair authority. Record the exact failed step
and retry command; do not clear state, revoke editing permission or repeat a
blocked remote action indefinitely. Resume from actual checkout and ledger
state, or continue safe local diagnosis while the remote prerequisite is absent.

## Decision notes

This capability is adapted from
[czm15053/write-notes-like-deepseek](https://github.com/czm15053/write-notes-like-deepseek).
See [source and adaptation details](source.md) before maintaining it.

Before a nontrivial engineering change, inspect repository instructions,
existing ADRs, decision records, and relevant documentation. Follow their
convention instead of creating a second system. Decision records are project
documentation: new projects use
`docs/decisions/<lifecycle>/<class>/YYYY-MM-DD-topic.md`, creating only the
directories actually needed.

Choose the owning document before writing:

- Usage guides and references explain how to use the current system and what
  it does. Update them when the change affects their readers.
- Decision records explain why a durable choice was made, the real alternatives,
  and its consequences. Add one only when that reasoning is useful beyond the
  diff and is not already maintained in an authoritative document.
- When an existing design document or ADR already owns the decision and rationale,
  update it and link to it. Do not create a matching note or a second design
  document merely to satisfy a workflow step. Update both usage documentation
  and a decision record only when each has distinct information to maintain;
  link between them rather than copying explanations, examples, or check results.
- Keep task progress and command logs in the task or pull request. Documentation
  and decision records are not mandatory outputs of every engineering change.

Existing `.agents/notes` projects keep using that root until deliberately
migrated. The helper uses the legacy root when it exists alone, and refuses
to choose silently when both roots exist. `AGENT_NOTE_ROOT` explicitly selects
one root. An archive that has never belonged to the selected root may remain
in the other root while its original sealed bytes are intact. Once an archive
belongs to the selected root, its earliest seal from either location remains
binding, even if another copy exists. Before migrating the bundled schema,
verify the old root and audit
incoming and outgoing links against their intended destinations. Links wholly
within the moved tree retain their meaning; equal directory depth does not
guarantee that links outside it do. Update active records and incoming path
references as needed. Never rewrite a sealed archive to repair a link. If an
archive's outgoing link would change destination, keep using the legacy root
unless an explicitly reviewed arrangement preserves its original target and
sealed bytes. When every link can retain its intended target, move the whole
tree (including archive seals) to `docs/decisions`, remove the empty old root,
and verify again. Historical archive seals remain enforced across this
migration. Existing ADR conventions with another layout stay in place.
An empty legacy directory left behind by a migration does not count as a
second record set.

- Lifecycles: `proposed`, `implemented`, `rejected`, `archived`.
- Classes: `feature`, `bug-fix`, `simplification`, `architecture`, `process`, `testing`.
- Write for durable behavior, architecture, cross-file contracts, tooling,
  testing strategy, persistence formats, meaningful tradeoffs, or postmortems.
- Skip formatting, spelling, styling without behavior changes, unambiguous
  renames, and local repairs whose intent and boundary are clear from the diff.
- First search active notes with `rg --hidden`, excluding `archived/`. Read
  related implemented and rejected decisions before choosing a direction.
- Update the owning note in place when only facts change. A reversed decision
  or rationale gets a new linked note; do not overwrite the old rationale.
- Classify overlapping notes immediately: unrelated, partly overlapping,
  absorbed, or obsolete proposal. Link partial overlaps; reject obsolete
  proposals rather than archiving them. Do not invent historical alternatives.
- Move a finished proposal to implemented in the same change as the code. Keep
  its original date, change Proposal to a present-tense Decision, and fold the
  acceptance criteria and risks into Consequences or Testing.
- Archive only implemented records that no longer carry an active constraint,
  after migrating unique reasoning. For an active note with inbound links,
  temporarily remove those links, create the archive snapshot, then restore the
  links targeting `archived/<class>/<note>.md`, remove the implemented source,
  and verify all notes in the same change. An existing archived note cannot be
  retargeted; keep its linked target available instead of archiving that target.
  Outgoing relative
  links must resolve to the same target from both lifecycle directories; rewrite
  a sibling link as `../../implemented/<class>/<note>.md` before archiving.
  The command rejects links whose meaning would change, including references from
  existing archives. It seals a snapshot and retains the implemented source so a
  concurrent editor save cannot be deleted. Compare both versions, finish any
  edits, recheck inbound links, and remove the source in the same reviewed change.
  Archive content is frozen; seals normalize CRLF and CR to LF so Git newline
  conversion preserves validity. Do not archive rejected
  proposals or keep valueless records just to fill an archive.

Use the [templates](../templates) for a new record. Notes use Simplified Chinese
unless the user's request or repository convention requires another language.
Record the problem, the current decision, real alternatives with their strongest
arguments, benefits, costs, and verification evidence. Keep private reasoning and
chat transcripts out of notes. Ask only about genuine unresolved decisions;
existing implementation authority does not require another confirmation ritual.

After changing notes, run from the project root using the installed plugin's
absolute helper path:

```powershell
node "<plugin-root>/plugins/engineering/scripts/notes.ts" verify
node "<plugin-root>/plugins/engineering/scripts/notes.ts" archive implemented/process/YYYY-MM-DD-topic.md
```

`AGENT_NOTE_ROOT` selects an explicit root using this same schema; it takes
precedence over automatic root selection. For an
existing ADR convention with another schema, set `AZSKILLS_NOTE_VALIDATION=external`
in the host environment before the request, then use the repository's own validator.
This disables bundled baseline/Stop checks while keeping note and goal guidance;
hooks do not execute an arbitrary replacement command. The bundled verifier checks
structure, status, sections, relative links, and archive seals. Relative evidence
links may point to existing files elsewhere in the same Git repository; outside
Git, destinations stay inside the note root. In Git repositories,
it preserves the first seal for each path across locally available history,
including already committed rewrites and deletion of the whole notes root.
Shallow history can only protect the revisions available locally; fetch earlier
history before checking older archives. Archive transitions use an exclusive lock
and atomic seal replacement. A concurrent command reports busy; retry it after
the first finishes. After a crash, inspect `.archive.lock` and any source/archive
pair before removing the lock. Human review still checks whether the reasons,
alternatives, and evidence are true. The optional upstream visual board is not
required by this workflow.

## Temporary scaffolding

Treat every file created only to run this task's checks as disposable,
including one-off validation scripts, harnesses, probes, screenshots, and
generated outputs wherever they are created. Register each new path before
creation in the session temporary-file manifest, following the Taste
temporary-files reference; register directory children individually. Keep
deliverables and existing user files out of the manifest. Keep scaffolding
only while verification or a build still needs it.

Cleanup is a hard delivery gate. After the final verification or build, stop
artifact writers and run the manifest's `clean` command. Require a successful
exit, then audit task changes and untracked files, including ignored paths,
for unregistered disposable artifacts. Confirm every task-owned disposable
path is absent; the cleaner skips retired entries and cannot discover
unregistered files. Retain a reusable tool only as an intentional maintained
deliverable with its own tests. Do not commit, open a pull request, merge, or
declare delivery complete while cleanup is unresolved. Preserve the manifest
and recovery records on failure, resolve the exact reported path, and report
what remains. Hook warnings allow independent development to continue; they
do not waive the delivery gate. Stop is the safety net, not the cleanup plan.
Never use wildcard or whole-directory deletion in place of this cleanup.
Existing project `.gitignore` matches are optional, not delivery blockers.
Clean only selected, verified disposable paths without asking, using the
temporary-files reference. Do not sweep ignored files in bulk.

Resuming interrupted work is part of the same gate. A manifest or owner record
left in the task root by an earlier conversation means that conversation may
have stopped before cleanup, so do not ignore it because this turn did not
write it. SessionStart and UserPromptSubmit sweep the task root: an inactive
session is cleaned with the ordinary registered-path guarantees, a session
that is still active is skipped, and a lost manifest is reclaimed only by its
exact artifact prefix. The current session and its subagents are excluded. If
the sweep reports a warning, resolve the exact path it names before delivery;
`sweep <session>` runs the same pass on demand.

## Destructive operations

Deletion is a high-impact operation. Never infer authorization from a cleanup
goal, an allowlist, a merged task, a temporary filename, or a clean Git status.
Every filesystem deletion requires a visible per-call human approval; delete
commands must never be auto-approved. The active deletion guard must reject
missing or ambiguous targets, wildcard/variable targets, system and user
locations, volume roots, paths outside the discovered project, and protected
repository state. If the active project root or target cannot be resolved,
fail closed and do not run the command. Do not evade the guard with another
shell, aliases, scripts, nested interpreters, or a different tool.

Use the narrowest exact path. Before cleanup, establish ownership and inspect
the exact targets, including ignored and untracked files; Git's clean status
does not prove that a worktree has no valuable data. Prefer non-recursive
removal and let Git refuse to remove a dirty worktree. Never use force removal,
recursive cleanup, globbing, or broad system commands to make cleanup succeed.
If ownership, scope, or contents are uncertain, preserve the data and report
the blocker. A registered temporary manifest grants authority only for the
exact safe paths it records; it does not authorize expanding scope or bypassing
the approval prompt.

Manifest cleanup is not a free-form deletion. Removing exact paths recorded in
the temporary manifest, or exact-prefix orphans that are old, outside any live
session, and provably disposable (plain files or empty directories), is the
sanctioned cleanup and needs no separate guesswork about scope. Anything
outside that set - an unregistered path, a non-empty directory, a live session,
a symbolic link, or an unreadable record - stays and is reported. The delivery
gate blocks commit, push, issue, pull request, and merge while such leftovers
remain, so resolve the exact reported path instead of deleting around it.

## Hook participation

- SessionStart and UserPromptSubmit load this workflow and instruct automatic
  native goal assessment before
  substantive work. SessionStart alone does not start a goal without a task.
  UserPromptSubmit establishes the request's note validation baseline;
  SessionStart initializes a missing baseline and preserves an existing one.
- SubagentStart, events carrying `agent_id`, and their recorded child sessions load the note discipline and
  preserve the parent's goal and validation baseline. Child Stop events do not
  consume the parent's repair interruption.
- PreToolUse removes `token_budget` from native Goal creation before execution
  on hosts supporting input rewrites. Calls omitting it are unaffected.
- Stop checks note changes against the baseline. Newly introduced validation
  errors receive one repair interruption per user request. Repeated failures
  warn without holding the session indefinitely. Existing errors do not create
  a new repair obligation. The check covers errors introduced in the shared
  working tree since the request baseline, including edits by concurrent writers.

Hooks emit host `additionalContext`; only the agent can execute native goal
tools. They do not call a hidden API, grant approvals, or guarantee a model will
follow an instruction. Errors in hook bookkeeping warn and fail open.
