---
name: headroom
description: Compress repetitive JSON, logs and structured tool outputs with Headroom; diagnose or prepare its automatically managed runtime.
---

# Headroom

Previews default to 4096 characters and carry the original SHA-256 hash. Retrieve original slices and verify the assembled original hash for complete recovery. Original retention is bounded and process-local; keep the source to survive eviction or restart. A preview is not lossless, but retrieval returns unchanged original text.

- If a follow-up needs search, retrieve a narrow original slice with `for_index=true`. After checking permission to index it, pass the returned JSON arguments to Context Mode `ctx_index` and scope `ctx_search` to that `source`. Without Context Mode, retrieve plain text. Do not index the compressed summary.

- Use `headroom_compress` for structured data already obtained on an approved tool path. Discover its live schema first; keep original input until you verify the result. Use `headroom_retrieve` for omitted details if the response provides a retrievable identifier. Never invent identifiers or assume lossy compression preserves every value.
- Use RTK for routine supported shell summaries, Context Mode for executing large authorized read-only investigations and indexing/searching documents, and TokenEconomizer for local environment facts and session accounting. Choose one output reducer per payload. Do not compress Context Mode search excerpts or RTK summaries again. Exact evidence stays raw.
- The MCP launcher prepares uv when absent, Python 3.12 and pinned `headroom-ai[mcp]==0.46.0` in user caches on first use. No global pip installation, API key or proxy is needed. First setup requires network; an uncached uv download additionally requires authenticated `gh` and `tar`. Restart after setup if the host startup deadline expires; cached startup reuses the environment.
- Diagnose with `node "<plugin-root>/scripts/run.mjs" --version`. Do not run upstream `mcp install`, `wrap`, or proxy configuration commands: the marketplace owns this server. Do not alter user configuration or reroute denied commands. Install/remove this plugin independently of the other three.
