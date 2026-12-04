# Temporary files

When a task creates screenshots, scratch fixtures, or build probes, register their exact paths before creating them. Engineering's hooks create a separate manifest for each session, then clean only its registered artifacts when the assistant finishes.

## Register before creation

SessionStart and UserPromptSubmit supply the task root, session id, manifest path, artifact prefix, and the installed helper's absolute path. SubagentStart records each child's id and parent relationship; later events using the child's own session id reuse that manifest. Child Stop never removes parent or sibling artifacts. The parent Stop collects child manifests after their writers finish. PreToolUse ensures the manifest exists even when a session resumes without startup. Run the supplied command from that task root. For example, with the helper path in `$helper`, the hook's session id in `$session`, and its artifact prefix in `$prefix`:

```powershell
$scratch = $prefix + 'render'
node $helper add $session $scratch directory
if ($LASTEXITCODE -ne 0) { throw 'Temporary directory registration failed.' }
node $helper add $session "$scratch/probe.txt" file
if ($LASTEXITCODE -ne 0) { throw 'Temporary file registration failed.' }
New-Item -ItemType Directory -Path $scratch
Set-Content -LiteralPath "$scratch/probe.txt" -Value 'temporary probe'
```

The JSON Lines manifest is `.tmp_azskills-<encoded-session-id>.jsonl` in the task root. Its header records version, canonical root, and session; each entry records a relative path and `file` or `directory` type. Initialization preserves an existing manifest, so an interrupted task can resume. A session-root record in `PLUGIN_DATA` binds subsequent hook events to the first task root, including nested worktrees and subagents; a cleanup error preserves that record for retry.

Register new task-owned paths only. Every top-level artifact name must begin with the supplied `.tmp_azskills-work-<session-hash>-` prefix. This disjoint namespace prevents two sessions from registering the same absent path. Existing files, absolute paths, parent traversal out of the task root, symbolic links and junctions are rejected. Keep deliverables out of the manifest. Register every directory child separately; a directory entry authorizes removing the directory only after it becomes empty. Keep temporary artifacts directly under the pinned task root using that prefix, including when developing in a nested worktree.

## Automatic cleanup and retry

Stop runs cleanup before allowing the assistant to finish. Stop any processes writing temporary artifacts first. The cleaner validates the entire manifest, removes registered children before their parents, and treats already-absent paths as complete. It uses file deletion and empty-directory removal; it never recursively deletes a directory. After checking every registered path is absent, it deletes the manifest last. An empty manifest follows the same verification and removal path.

A type change, symbolic link, unregistered directory content, locked file, or malformed manifest leaves the manifest for recovery. The first Stop failure blocks completion so the affected path can be repaired. Initialization checks the manifest's stored structure and path namespace; cleanup additionally checks the current artifact types and links. A registered artifact replaced with a link therefore blocks cleanup while ordinary tools remain available to repair that exact path without following its target. Keep its entry until cleanup verifies absence.

A failed PreToolUse initialization suspends ordinary tools while allowing read-file tools, a patch naming the exact absolute manifest path with forward slashes, and the supplied helper's exact `inspect`, `init`, `clean`, or `recover-lock` command. The denial message emits a separate literal command for each action. Copy those commands exactly while tools are suspended: `$helper` and `$session` substitutions are rejected before shell expansion. Run the emitted `inspect` command to read malformed manifest data, then patch the exact manifest path while preserving registered entries and unrelated content. Run the emitted `clean` command after resolving the cause.

`init <session>` creates a manifest when working outside hook startup; `inspect <session>` reads the manifest without parsing or changing it; `add <session> <relative-path> [file|directory]` registers a new artifact; `clean <session>` performs the same cleanup used by Stop. Commands run from the manifest's task root.

Each modifying operation holds an exclusive `.jsonl.lock` file containing its process id and removes it when finished. Concurrent operations wait for the lock; a busy error after that wait means retry after the owner finishes. If a process crashes and leaves its lock, copy the literal `recover-lock` command from the denial message. This checks that the recorded process no longer exists before removing that exact lock; it refuses live owners and unverifiable records. An unverifiable lock requires external inspection and exact-path repair outside the guarded session. A lock-release failure never replaces an earlier cleanup error; the manifest stays available until verified cleanup succeeds. Do not replace manifest cleanup with wildcard deletion, filename searches, or recursive removal of `temp`, `tmp`, or another shared directory.
An unrepaired repeated Stop failure stops the run with `continue: false` and an explicit cleanup-incomplete reason. It does not report successful completion. The manifest and session-root record remain available for explicit recovery with `clean`.
