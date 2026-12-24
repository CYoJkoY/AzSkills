---
name: rtk
description: Use the RTK CLI explicitly to shorten repetitive read-only Git and other supported command outputs, without automatic Codex command rewriting.
---

# RTK

- Verify `rtk --version` and `rtk --help`. If unavailable, use the normal tool and point the user to the official [RTK releases](https://github.com/rtk-ai/rtk/releases). The plugin does not install a binary or edit host configuration.
- Use explicit commands like `rtk git status --short` for supported read-only summaries. Use native PowerShell for filesystem operations. Use native `git` or `gh` for mutations or remote operations, and skip RTK for machine-readable, exact, or approval-sensitive output.
- Keep `rtk init --codex` and the `rtk hook codex` rewrite disabled for this profile. Do not use `rtk proxy`, context-mode, or another wrapper to rerun a rejected command. Do not double-process outputs already being indexed with Context Mode.
