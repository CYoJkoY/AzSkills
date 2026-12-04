# Temporary files

When a task creates screenshots, scratch fixtures, or build probes, register their exact paths before creating them. Engineering's hooks create a separate manifest for each session, then clean only its registered artifacts when the assistant finishes.

## Register before creation

SessionStart and UserPromptSubmit supply the task root, session id, manifest path, and the installed helper's absolute path. PreToolUse ensures the manifest exists even when a session resumes without startup. Run the supplied command from that task root. For example, with the helper path in `$helper` and the hook's session id in `$session`:

```powershell
node $helper add $session .tmp_render directory
node $helper add $session .tmp_render/probe.txt file
New-Item -ItemType Directory -Path .tmp_render
Set-Content -LiteralPath .tmp_render/probe.txt -Value 'temporary probe'
```

The JSON Lines manifest is `.tmp_azskills-<encoded-session-id>.jsonl` in the task root. Its header records version, canonical root, and session; each entry records a relative path and `file` or `directory` type. Initialization preserves an existing manifest, so an interrupted task can resume.

Register new task-owned paths only. Existing files, absolute paths, parent traversal out of the task root, symbolic links and junctions are rejected. Keep deliverables out of the manifest. Register every directory child separately; a directory entry authorizes removing the directory only after it becomes empty. Artifacts created from a nested worktree still use paths relative to the hook's task root. Keep temporary artifacts under that root so Stop can verify them.

## Automatic cleanup and retry

Stop runs cleanup before allowing the assistant to finish. Stop any processes writing temporary artifacts first. The cleaner validates the entire manifest, removes registered children before their parents, and treats already-absent paths as complete. It uses file deletion and empty-directory removal; it never recursively deletes a directory. After checking every registered path is absent, it deletes the manifest last. An empty manifest follows the same verification and removal path.

A type change, symbolic link, unregistered directory content, locked file, or malformed manifest blocks completion and leaves the manifest for recovery. Tool calls remain available to repair the affected path or manifest. Resolve the reported cause while preserving unrelated content, then retry:

```powershell
node $helper clean $session
```

`init <session>` creates a manifest when working outside hook startup; `add <session> <relative-path> [file|directory]` registers a new artifact; `clean <session>` performs the same cleanup used by Stop. Commands run from the manifest's task root.

Each operation holds an exclusive `.jsonl.lock` file and removes it when finished. Concurrent operations return a busy error and must retry after the owner finishes. If a process crashes and leaves its lock, confirm that operation is no longer running before removing that exact lock. Do not replace manifest cleanup with wildcard deletion, filename searches, or recursive removal of `temp`, `tmp`, or another shared directory.
