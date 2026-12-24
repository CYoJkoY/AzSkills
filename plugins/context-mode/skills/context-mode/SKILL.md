---
name: context-mode
description: Use the Context Mode Codex MCP server to index and search large local outputs, check session statistics, and diagnose setup.
---

# Context Mode

- Use Context Mode to search or index large, authorized local data. For setup diagnostics prefer `ctx_stats` first; `ctx_doctor` can check for updates over the network.
- `ctx_execute` and `ctx_batch` keep output out of the conversation, but are not OS sandboxes. Keep mutations, sensitive paths, and commands that require Codex shell approval on their normal approved tool path. Do not reroute denied commands.
- When RTK is enabled, choose it instead for supported, routine read-only shell summaries. Prefer raw data for exact output and full datasets.
- Update through the AzSkills marketplace, not the upstream `ctx_upgrade` tool. Do not set or infer a native Goal token budget.
