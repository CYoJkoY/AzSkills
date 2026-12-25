---
name: taste
description: Apply GPT with Taste's judgment, collaboration, and execution behavior through Codex hooks and reusable role prompts.
version: 1.0.0
status: module
family: operations
modes: [main, subagent, independent]
---

# GPT with Taste

This module preserves GPT with Taste as an AzSkills capability. Codex plugin hooks automatically load the Main recipe at session start, the user steer on each request, the Sub steer for child sessions, and the agent steer after supported local-agent waits.

## Contract

- Use when: work benefits from decisive judgment, ongoing ownership, agent collaboration, and clear delivery.
- Do not use when: GPT with Taste behavior is not part of the task context.
- Owns: role prompts and lifecycle steering for Main, Sub, and Independent agents.
- Inputs: Codex lifecycle events and the user's current task.
- Outputs: role behavior loaded automatically and prompts available for explicit standalone use.
- Compose with: the AzSkills module that owns the requested artifact.
- Gates: follow the user's latest language, preserve agent ownership, keep tool actions within actual authorization, run Windows terminal work in PowerShell 7, and deliver repository work through the issue-to-merge route.

## Modes

| Mode | Use when | Workflow | Output |
| :--- | :--- | :--- | :--- |
| main | Primary assistant work in Codex | Load at session start; refresh request steering on user turns | Taste Main behavior |
| subagent | Delegated work | Apply Sub role on child startup and child input | Bounded delegated behavior |
| independent | Standalone agent work | Load the complete Independent recipe when that role is requested | Independent role behavior |

## Workflow

1. Codex SessionStart loads the complete Main recipe.
2. UserPromptSubmit injects the user steer alongside AzSkills task routing.
3. SubagentStart and child prompts receive the Sub steer.
4. A completed supported local-agent wait injects the agent steer into Main; timeouts, partial results, and child results are ignored.
5. A `PreToolUse` guard in `plugins/codex-plugin/hooks/powershell-guard.ts` blocks shell tools that would run `cmd`, `bash`, `sh`, `wsl`, Git Bash, or Windows PowerShell 5.1 on Windows, so the PowerShell 7 rule holds even when a prompt or script assumes another interpreter.
6. Every development flow uses a session temporary-file manifest; subagents receive isolated child manifests collected by the parent Stop. SessionStart, UserPromptSubmit, and SubagentStart initialize them, PreToolUse ensures they exist, and Stop cleans only registered paths and deletes manifests last. SessionStart and UserPromptSubmit also sweep manifests abandoned by interrupted conversations in the same task root, cleaning inactive sessions, skipping active ones, and reclaiming a lost manifest only by its exact artifact prefix. Register each new disposable path before creation, including directory children and one-off validation scripts wherever placed; keep deliverables out of the manifest. After final verification or build, stop writers, run manifest `clean`, and require success. Audit task changes and untracked files, including ignored paths, for unregistered disposable artifacts; confirm every task-owned disposable path is absent before commit, pull request, or merge. Unresolved cleanup blocks delivery. Retain reusable tools only as intentional tested maintained deliverables. Lifecycle-hook warnings allow continued development without waiving this gate; preserve manifest recovery records and resolve the reported path on failure. Stop is the safety net, not the cleanup plan. Never wildcard-delete. Follow [Temporary files](../../plugins/codex-plugin/taste/references/temporary-files.md).
   Existing project `.gitignore` matches may remain. Remove a specific path confirmed disposable with `remove-ignored` without asking; never sweep ignored paths in bulk or add them to the manifest after creation.
7. Load a complete Sub or Independent recipe when a separate agent needs the full role contract.

## Role prompts

- [Main behavior](../../plugins/codex-plugin/taste/recipe/main.md) defines the primary assistant role.
- [Subagent behavior](../../plugins/codex-plugin/taste/recipe/sub.md) defines delegated work.
- [Independent agent behavior](../../plugins/codex-plugin/taste/recipe/independent.md) defines standalone agent work.

## Automatic steering

- [User request steer](../../plugins/codex-plugin/taste/prompts/user-steer.md) reinforces proactive behavior on each user turn.
- [Subagent steer](../../plugins/codex-plugin/taste/prompts/sub-steer.md) preserves delegated role boundaries.
- [Agent result steer](../../plugins/codex-plugin/taste/prompts/agent-steer.md) helps Main reconcile completed work.

The Codex hook implementation is in `plugins/codex-plugin/taste/hooks`. It matches only local `wait_agent` tool variants and injects agent guidance only for completed results or the supported mailbox wake response.

## Quality gates

- [ ] The hook event is routed to its intended Main or child consumer.
- [ ] Main agent steering is emitted only for completed results or the supported mailbox wake event.
- [ ] The Codex hook output names the actual event and emits valid JSON.
- [ ] Terminal work stays in PowerShell 7 on Windows; the guard denies `cmd`, `bash`, `sh`, `wsl`, Git Bash, and `powershell.exe` at the command position and inside nested command strings.
- [ ] Repository delivery defaults to issue, branch, commit, pull request, and merge after checks.
- [ ] Temporary-file hooks run at start, before tools, and at Stop; only registered paths are removed, abandoned sessions are swept at session and prompt boundaries, and the manifest survives every incomplete cleanup.
- [ ] Registered artifacts are removed and verified absent before delivery, not only at Stop.
- [ ] Full role recipes remain available to callers that need them.

## Output contract

Steering hooks emit Codex `hookSpecificOutput` with the originating `hookEventName` and `additionalContext`; unsupported or incomplete steering events continue without context. Temporary-file hooks require `cwd` and `session_id`, plus `agent_id` for SubagentStart. Initialization, tool-time maintenance, cross-session sweep, and Stop failures report a warning and continue. Cleanup failures retain recovery data and identify recovery commands without blocking development or ending the session.

## References

- [Main behavior](../../plugins/codex-plugin/taste/recipe/main.md)
- [Subagent behavior](../../plugins/codex-plugin/taste/recipe/sub.md)
- [Independent behavior](../../plugins/codex-plugin/taste/recipe/independent.md)
- [Hook implementation](../../plugins/codex-plugin/taste/hooks/steer.ts)
- [PowerShell 7 guard](../../plugins/codex-plugin/hooks/powershell-guard.ts)
