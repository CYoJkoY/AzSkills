# Temporary files

When a coding session starts, a prompt arrives, or the session stops, the same
lifecycle hook also prunes stale `origin` tracking refs and reclaims safe local
task branches. It removes a branch only when the checkout is clean, `gh`
confirms its pull request is merged into the configured `origin/HEAD` base from
the repository configured as `origin`, the branch still points at that pull
request's head commit, and no worktree has the branch checked out. The current
branch is always kept.

Git deletion uses `branch -D` because squash merges rewrite the branch into one
new commit on the base, so the branch tip is normally not an ancestor and
`branch -d` would refuse. The verified merged pull request is the deletion
authority; when the tip is not an ancestor of the base, the reclaimed branch is
reported as rewritten history. Uncertain PR or Git state, a mismatched head
commit, an open pull request, or a dirty checkout keeps the branch and reports a
warning.

When a task creates screenshots, scratch fixtures, or build probes, register their exact paths before creating them. The first registration creates a separate manifest for the session; Engineering's hooks clean only its registered artifacts when the assistant finishes.

## Register before creation

SessionStart and UserPromptSubmit supply the task root, session id, manifest path, artifact prefix, and the installed helper's absolute path. SubagentStart records each child's id and parent relationship; later events using the child's own session id reuse that ownership. Child Stop never removes parent or sibling artifacts. The parent Stop collects child manifests after their writers finish. Startup and PreToolUse validate and repair an existing manifest without creating an empty one. Successful cleanup removes the manifest last; subsequent lifecycle events leave it absent until another path is registered or `init` is explicitly requested. Failed cleanup keeps its manifest and recovery records for retry. Run the supplied command from that task root. For example, with the helper path in `$helper`, the hook's session id in `$session`, and its artifact prefix in `$prefix`:

```powershell
$scratch = $prefix + 'render'
node $helper add $session $scratch directory
if ($LASTEXITCODE -ne 0) { throw 'Temporary directory registration failed.' }
node $helper add $session "$scratch/probe.txt" file
if ($LASTEXITCODE -ne 0) { throw 'Temporary file registration failed.' }
New-Item -ItemType Directory -Path $scratch
Set-Content -LiteralPath "$scratch/probe.txt" -Value 'temporary probe'
```

The JSON Lines manifest is `.tmp_azskills-<encoded-session-id>.jsonl` in the task root. Its header records version, canonical root, and session; each entry records a relative path, `file` or `directory` type, and `present`, `removing`, or `absent` state. Entries without a state from an older manifest remain `present`. Initialization preserves an existing manifest, repairs an incomplete header, and removes an unterminated partial record after the last complete entry, so an interrupted task can resume. A session-root record in `PLUGIN_DATA` binds subsequent hook events to the first task root, including nested worktrees and subagents; a cleanup error preserves that record for retry.

Register new task-owned paths only. Every top-level artifact name must begin with the supplied `.tmp_azskills-work-<session-hash>-` prefix. This disjoint namespace prevents two sessions from registering the same absent path. Existing files, absolute paths, parent traversal out of the task root, symbolic links and junctions are rejected. Keep deliverables out of the manifest. Register every directory child separately; a directory entry authorizes removing the directory only after it becomes empty. Keep temporary artifacts directly under the pinned task root using that prefix, including when developing in a nested worktree.

## Mandatory delivery gate

Treat every task-created file used only for verification as disposable,
including one-off validation scripts, test scripts, harnesses, probes,
screenshots, and generated outputs, even outside a scratch directory. Register
each path before creation. After final verification or build, stop writers
and run `clean`; require a successful exit. The cleaner verifies removal or
observed absence of each present entry, skips retired entries, and removes the
manifest last. Separately audit task changes and untracked files, including
ignored paths, for unregistered disposable artifacts the manifest cannot see.
Confirm that every mandatory task-owned disposable path is absent. Retain a
reusable tool only as an intentional maintained deliverable with tests. Any
remaining mandatory disposable path or unresolved manifest cleanup blocks
commit, pull request, merge, and final delivery; optional ignored candidates
may remain. Preserve the manifest and recovery records on failure.
Lifecycle-hook warnings allow continued development without waiving this
gate. Stop is the safety net, not the cleanup plan. This gate never authorizes
wildcard or recursive cleanup.

## Optional ignored candidates

`.gitignore` grants permission, not a cleanup requirement. If you identify a
specific ignored path as disposable, you may remove it without asking the user.
From the task root, use `node $helper remove-ignored $session <relative-path>`.
It verifies a repository `.gitignore` match and removes only the selected
untracked regular file or empty directory. It refuses links, protected paths,
nested repositories, Git metadata, and session lifecycle paths. It never recurses.
Do not infer that every ignored path is disposable or delete ignored paths in bulk.

Stop and the delivery gate keep their required cleanup unchanged. They do not
scan for or remove optional ignored paths, and leaving those paths does not
block delivery. If a new temporary path must be removed, register it in the
session manifest before creation, even when it is also ignored.

## Automatic cleanup and retry

Stop attempts cleanup when the assistant finishes. Stop any processes writing temporary artifacts first. The cleaner validates the entire manifest's structure and namespace before deleting anything, removes registered children before their parents, and considers only `present` entries. Before removal or recording observed absence, it commits `removing` to retire that entry's deletion permission. A path already absent is recorded `absent`, never deleted. A path removed by this cleanup is also recorded `absent` once its verified removal is complete. Subsequent cleanup skips `absent` and `removing` entries without inspecting or deleting their paths, even if a new file later occupies one. An interrupted `removing` entry retains the manifest with an inspection warning: it does not claim verified absence and cannot automatically authorize another deletion. Inspect and resolve the exact path, then explicitly register it while absent to authorize a new creation and cleanup cycle. The cleaner uses file deletion and empty-directory removal; it never recursively deletes a directory. After all entries are `absent`, it deletes the manifest last. An empty manifest follows the same verification and removal path.

A type change, symbolic link, unregistered directory content, locked file, or malformed manifest leaves the manifest for recovery. Hook failures produce diagnostics and allow development and turn completion to continue, including repeated Stop events. Initialization checks the manifest's stored structure and path namespace; cleanup additionally checks each artifact's current type and links before deletion. An ordinary artifact deletion failure does not prevent cleanup of independent entries. If a state-log append cannot be committed, cleanup stops before processing later entries and retains recovery records for retry. A failed child session does not prevent cleanup of healthy siblings or the parent; the parent ownership record remains available for retry. Keep failed entries until cleanup verifies absence, and report unresolved cleanup rather than claiming it succeeded.

A failed initialization warns without changing tool permissions. Diagnostics provide `inspect`, `clean`, and `recover-lock` commands to run from the task root. Use `inspect` to read malformed data, then repair the exact manifest while preserving registered entries and unrelated content. Run `clean` after resolving the cause. Successful PreToolUse checks emit only a continuation response; registration guidance is supplied at startup and on user prompts instead of being repeated on every tool call.

`init <session>` explicitly creates a manifest; `inspect <session>` reads the manifest without parsing or changing it; `add <session> <relative-path> [file|directory]` creates the manifest if needed and registers a new artifact; `clean <session>` performs the same cleanup used by Stop; `sweep <session>` reclaims abandoned sessions in the same task root; `offline-clean <session>` reclaims registered paths and provably disposable orphans without reading transcripts, the same mandatory pass the delivery gate runs. Commands run from the manifest's task root.

Each operation that modifies a manifest holds an exclusive `.jsonl.lock` file containing its process id and removes it when finished. Concurrent operations wait for the lock. Main-lock creation and stale-lock recovery both hold an exclusive `.jsonl.lock.gate` directory, so a recovering process cannot remove a new owner's lock. A new operation checks the owner after that wait, removes the lock when the recorded process no longer exists, and continues. Wait for a live owner to finish; `recover-lock` refuses to remove its lock. Locks from exited owners are recovered automatically or with `recover-lock`; unverifiable records require inspection and repair of the exact lock. A crash during lock arbitration leaves the gate for inspection; it is never automatically reclaimed. Stop all manifest users before removing that exact empty gate and retrying. Registration and state changes use a synced append so another cleanup can continue from the committed record after interruption. Known deletion errors that leave the artifact untouched (such as a nonempty directory or denied access) restore `present` for retry; ambiguous errors retain `removing`. A lock-release failure never replaces an earlier cleanup error; recovery records preserve verified absent states. Do not replace manifest cleanup with wildcard deletion, filename searches, or recursive removal of `temp`, `tmp`, or another shared directory.

## Cross-session takeover

A network interruption, a closed conversation, or a crash can leave another session's manifest behind in a task root, and a continued conversation in a new session must not ignore that garbage because it did not write the manifest itself. At SessionStart and UserPromptSubmit, the root session sweeps the other sessions recorded in the same task root. Subagents do not sweep, and tool-time events only validate the current manifest.

A session is reclaimed only when it shows no recent activity: no live `.jsonl.lock` owner, and no manifest write, transcript write, or artifact write within two hours. The transcript is looked up by session id under `CODEX_HOME\sessions` and `CODEX_HOME\archived_sessions`; a session still open in another window keeps changing its transcript and is skipped. The current session and its child subtree are always excluded. When the manifest still exists, the sweep resumes the ordinary cleanup: exact registered paths, children before parents, empty directories only, `removing` entries left for inspection, and recovery records on failure. When only the manifest was lost, artifacts are reclaimed by that session's exact artifact prefix, one path at a time, never recursively or by wildcard; symbolic links and unsupported types are kept with a warning. A failed sweep keeps the manifest or owner record so a later conversation retries it. The lifecycle hook reports a sweep error as a warning that does not block the turn.

## Delivery gate and Stop interruption

The delivery gate runs on PreToolUse before a command that records or publishes state: `git commit`, `git push`, `git merge`, and `gh issue|pr` create, merge, edit, comment, or close. It takes the roots recorded in `PLUGIN_DATA` for the project and runs the offline pass (`offline-clean`) on each. A root still holding leftovers that cannot be proven disposable denies the command with the exact paths, so garbage is resolved before it is committed or published rather than after. A non-empty directory whose manifest was lost is kept, because nothing inside it is registered and its contents cannot be proven disposable; only empty directories and plain files with the session's exact prefix are reclaimed. A live lock is skipped.

Stop also runs the offline pass after cleaning its own session. When leftovers remain and the event is not already a repeated Stop (`stop_hook_active`), it interrupts once with the exact paths; the repeated Stop reports them without looping. This makes a forgotten cleanup visible at the end of the turn instead of silently accumulating across sessions. Neither the gate nor Stop ever authorizes wildcard or recursive cleanup; they remove only registered exact paths or exact-prefix orphans that are old and provably disposable.

Explicit helper commands still exit nonzero when their operation fails. This lets callers distinguish verified cleanup from pending maintenance without making the lifecycle hooks a development gate.
