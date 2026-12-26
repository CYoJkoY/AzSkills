---
name: rtk
description: Use the RTK CLI explicitly to shorten repetitive read-only Git and other supported command outputs, without automatic Codex command rewriting.
---

# RTK

Prefer Context Mode for large searchable reads, Headroom for repetitive raw JSON, and TokenEconomizer for environment facts if available. Never stack reducers on the same output.

- Before the first RTK use in a session, run `node "<plugin-root>/scripts/resolve.mjs"` with the absolute plugin root (two directories above this skill). The resolver checks `rtk --version` on PATH, then checks the AzSkills user cache. If neither is usable, it prepares the verified official RTK OSS release through authenticated `gh` and `tar`. Use the normal shell permission flow for that download.
- Call the returned executable path explicitly, for example `& $RtkPath git status --short` in PowerShell. If setup fails or Node is missing, report the reason and use the native command. Use native PowerShell for filesystem operations and native `git` or `gh` for mutations, remote operations, or commands requiring exact output or approval.
- Keep `rtk init --codex` and the `rtk hook codex` rewrite disabled for this profile. Do not use `rtk proxy`, context-mode, or another wrapper to rerun a rejected command. Do not double-process outputs already being indexed with Context Mode.
