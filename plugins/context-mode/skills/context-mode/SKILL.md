---
name: context-mode
description: Use the Context Mode Codex MCP server to index and search large local outputs, check session statistics, and diagnose setup.
---

# Context Mode

RTK events still reach native Context Mode hooks. Index a saved RTK `--original` path for exact follow-up evidence; observation is not a second compression. Search excerpts are selected original text, not the full original. Read the source for complete exact output.

- For a Headroom handoff, accept only an authorized original slice from `headroom_retrieve` with `for_index=true`. Pass its `content` and `source` to `ctx_index`, then scope `ctx_search` to that source. Reuse existing indexed sources instead of fetching them again.

- Before large authorized reads, prefer `ctx_execute` or `ctx_batch` with a narrow query, or `ctx_index` by path then `ctx_search`. Native shell output is not automatically hidden. Leave repetitive raw JSON to Headroom and environment facts to TokenEconomizer when available. Never reduce the same output twice.

- Use Context Mode to search or index large, authorized local data. For setup diagnostics prefer `ctx_stats` first; `ctx_doctor` can check for updates over the network.
- `ctx_execute` and `ctx_batch` keep output out of the conversation, but are not OS sandboxes. Keep mutations, sensitive paths, and commands that require Codex shell approval on their normal approved tool path. Do not reroute denied commands.
- When RTK is enabled, choose it instead for supported, routine read-only shell summaries. Prefer raw data for exact output and full datasets.
- Update through the AzSkills marketplace, not the upstream `ctx_upgrade` tool. Do not set or infer a native Goal token budget.
