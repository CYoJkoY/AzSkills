---
name: rtk
description: Use the RTK CLI explicitly to shorten repetitive read-only Git and other supported command outputs, without automatic Codex command rewriting.
---

# RTK

Prefer Context Mode for large searchable reads, Headroom for repetitive raw JSON, and TokenEconomizer for environment facts if available. Never stack reducers on the same output.

- For one-shot local Git summaries use `node "<plugin-root>/scripts/resolve.mjs" status`, `changes` or `history`. Use the absolute plugin root (two directories above this skill). No argument returns the executable path. The resolver checks PATH, then the AzSkills cache, then prepares the verified release through authenticated `gh` and `tar` with normal shell permissions.
- Call the returned executable path explicitly, for example `& $RtkPath git status --short` in PowerShell. If setup fails or Node is missing, report the reason and use the native command. Use native PowerShell for filesystem operations and native `git` or `gh` for mutations, remote operations, or commands requiring exact output or approval.
- Keep `rtk init --codex` and the `rtk hook codex` rewrite disabled for this profile. Do not use `rtk proxy`, context-mode, or another wrapper to rerun a rejected command. Do not double-process outputs already being indexed with Context Mode.
