# Engineering workflow

Engineering includes decision notes and automatic native Codex goal selection.
Read this workflow before choosing a specialist contract. It applies without a
manual skill invocation or a manual request to enter Goal mode.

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
   Do not set `token_budget` unless the user explicitly supplies one.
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

## Decision notes

This capability is adapted from
[czm15053/write-notes-like-deepseek](https://github.com/czm15053/write-notes-like-deepseek).
See [source and adaptation details](source.md) before maintaining it.

Before a nontrivial engineering change, inspect repository instructions and
existing ADRs or decision records. Follow their convention instead of creating
a second system. Otherwise use `.agents/notes/<lifecycle>/<class>/YYYY-MM-DD-topic.md`,
creating only the directories actually needed.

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

`AGENT_NOTE_ROOT` selects an alternative root using this same schema. For an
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
Disposable verification scripts, one-off validation scripts, harnesses, probes, screenshots, and generated
outputs stay out of the delivered tree. Register each new path in the session
temporary-file manifest before creating it, following the Taste
temporary-files reference. Keep the scaffolding only while the final
verification or build still needs it. After the last run, delete the artifacts
or run the manifest's `clean` command, confirm every path is absent, and only
then treat the task as complete or open the delivery pull request. Never commit
scaffolding. When cleanup fails, keep the manifest and recovery record, resolve
the exact reported path, and report what remains and why; do not claim a clean
tree or delete by wildcard.

Treat every file created only to run this task's checks as disposable,
including one-off test or validation scripts, harnesses, probes, screenshots,
and generated outputs wherever they are created. Cleanup is a hard delivery
gate: after the final check, stop artifact writers and run the manifest's
`clean` command. Require successful exit and verified absence of every
registered path, then inspect task changes and untracked files for unregistered
disposable artifacts. Remove them or convert a justified reusable tool into
an intentional maintained deliverable with its own tests. Do not commit, open
a pull request, or merge while any task-created disposable artifact remains or
cleanup is unresolved. When cleanup fails, keep the manifest recovery record,
resolve the exact path, and report what remains; never use wildcard deletion.

## Hook participation

- SessionStart and UserPromptSubmit load this workflow and instruct automatic
  native goal assessment before
  substantive work. SessionStart alone does not start a goal without a task.
  UserPromptSubmit establishes the request's note validation baseline;
  SessionStart initializes a missing baseline and preserves an existing one.
- SubagentStart, events carrying `agent_id`, and their recorded child sessions load the note discipline and
  preserve the parent's goal and validation baseline. Child Stop events do not
  consume the parent's repair interruption.
- Stop checks note changes against the baseline. Newly introduced validation
  errors receive one repair interruption per user request. Repeated failures
  warn without holding the session indefinitely. Existing errors do not create
  a new repair obligation. The check covers errors introduced in the shared
  working tree since the request baseline, including edits by concurrent writers.

Hooks emit host `additionalContext`; only the agent can execute native goal
tools. They do not call a hidden API, grant approvals, or guarantee a model will
follow an instruction. Errors in hook bookkeeping warn and fail open.
