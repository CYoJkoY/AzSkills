---
name: tokeneconomizer
description: Check the AzSkills TokenEconomizer profile, its local repository facts, and its session accounting without enabling tool pruning or remote model calls.
---

# TokenEconomizer

Reuse applicable startup facts before running discovery commands. Confirm stale or conflicting facts against the current workspace. The lightweight Node PostToolUse observer advises routing for large raw results without rewriting output or starting Python. Accounting runs at session boundaries.

Leave routine shell summaries to RTK, large searchable reads to Context Mode and repetitive structured payloads to Headroom when available. Do not reprocess their summaries.

- Run `node <installed-plugin-root>/scripts/run.mjs status` from the current repository with the path quoted if needed. This reads the AzSkills profile, not the upstream plugin's state. Use Python 3.10 or newer.
- AzSkills enables local `envfacts` and accounting. It keeps tool pruning, the loop guard, feedback prompts, model side calls, repo maps, and history import off even if enabled in upstream settings. It does not change Codex configuration or native Goal budgets.
- If an upstream TokenEconomizer plugin is also installed, ask the user to disable the other copy before trusting these hooks. Don't edit user settings or historical state automatically.
