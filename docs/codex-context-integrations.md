# Context Mode, RTK, Headroom and TokenEconomizer for Codex

Install any subset from the AzSkills marketplace. Using all four is optional.
These plugins run locally. They do not set a native Codex Goal `token_budget` or
change the user's existing Codex config outside normal Codex install/remove.

| Plugin | Role | Dependencies and boundaries |
| --- | --- | --- |
| `headroom` | Compress repetitive JSON and logs on request | Node, network for initial setup, authenticated `gh` and `tar` only if uv is absent and uncached. |
| `context-mode` | Index/search large outputs and restore context across compaction | Bundled MCP and hook runtime. Requires Node 24.15+ with `node:sqlite`. No npm install or auto-approval override. |
| `rtk` | Compress supported routine read-only shell output | Node and a working RTK on PATH, or a verified RTK OSS v1.4.0 prepared on first use. Only an uncached download needs authenticated `gh`, network access, and `tar`. |
| `tokeneconomizer` | Learn local repository environment facts and account for sessions | Node 22.18+ and Python 3.10+ on PATH, or an absolute Python executable in `TE_PYTHON`. The bundled Python core uses the standard library. |

## Install and migrate

In PowerShell 7, register the remote marketplace and install the plugins you need:

```powershell
codex plugin marketplace add https://github.com/CYoJkoY/AzSkills.git
codex plugin add context-mode@azskills
codex plugin add rtk@azskills
codex plugin add tokeneconomizer@azskills
codex plugin add headroom@azskills
```

If the remote marketplace is already registered, skip `marketplace add` and run
`codex plugin marketplace upgrade azskills`. Check `codex plugin marketplace list --json`:
the single AzSkills source should be the Git URL. Only if it points to a local
checkout, remove that registration with `codex plugin marketplace remove azskills`
before adding the Git URL. A local cache root for a Git URL is normal.
Restart Codex after installing or upgrading.
For enabled hook plugins, use `/hooks` to inspect and trust only the expected
entries from these packages; review them again after an update. Declining trust
keeps those hooks inactive. Context Mode's MCP uses separate tool permissions.

Before using these together, disable any other Context Mode or TokenEconomizer
plugin instance, legacy global integration hooks, and any manually configured
second Context Mode MCP server. In particular, `rtk init --codex` installs an
automatic `PreToolUse` command rewrite; the AzSkills RTK plugin does not remove
it. Inspect existing user/workspace hook files and retire only that RTK entry
and stale automatic-prefix instructions. Back up config first and preserve
unrelated hooks. Consult [RTK's upstream uninstall guidance](https://github.com/rtk-ai/rtk/blob/develop/hooks/codex/README.md)
if you installed it through RTK.

## Use and verify

Choose one reducer per payload. Context Mode recognizes `exec_command` and
`shell_command` as well as `Bash`, but cannot retroactively hide shell output.
For large approved reads start with `ctx_index` by path and `ctx_search` or
use `ctx_execute` with a narrow query. Keep exact evidence raw.

For a one-shot Git summary, call `node "<rtk-root>/scripts/resolve.mjs" status`,
`changes` or `history`. Add `--original <new-absolute-path>` to save the exact
stdout from a single Git execution before filtering it. The receipt includes a
SHA-256 hash and byte count; the preview is capped at 4096 bytes. Existing files
are never overwritten. Index that original path with Context Mode for follow-up
searches. Without this option an RTK summary is not a recoverable original.
Context Mode forwards RTK events to its native hooks instead of skipping them.
TokenEconomizer observes each result in Node, without starting Python, and offers
a brief routing hint only for large raw results. Session folds still do accounting.

For a search after compression, call `headroom_retrieve` with `for_index=true`,
`identifier`, `offset` and `length`. After confirming the slice is suitable for
local storage, pass the returned JSON object to `ctx_index` and use that same
`source` with `ctx_search`. This indexes original text, not an approximation.
The index can outlive Headroom's cache. Without Context Mode use plain retrieval.

Headroom starts an isolated Python 3.12 environment with `headroom-ai[mcp]==0.46.0`
via uv on MCP startup. Missing uv is bootstrapped under `azskills/headroom`
in the user cache (override with absolute `AZSKILLS_HEADROOM_HOME`). No proxy,
key or global pip install is needed. Restore network access and restart on
setup failure; diagnose with `node "<headroom-root>/scripts/run.mjs" --version`.
Call `headroom_compress` with raw `content`, then `headroom_retrieve` with
the returned id as `identifier`, character offset and length. The adapter keeps
up to 32 originals and 8 MiB total in process memory, oldest evicted first.
Its default preview is limited to 4096 characters (`preview_chars` is adjustable)
and includes the original SHA-256 hash. Recover the full original in character
slices and compare the hash before treating recovery as complete. Keep the source
when recovery must survive a restart; previews and search excerpts are not originals.
After eviction or restart reread the source. `headroom_stats` counts characters,
not billed tokens. Do not paste large files into chat just to compress them.

1. Resolve RTK and run it explicitly in a repo.

   ```powershell
   $RtkPath = node "<installed-plugin-root>/scripts/resolve.mjs"
   if ($LASTEXITCODE -eq 0) { & $RtkPath git status --short }
   else { git status --short }
   ```

   The resolver reuses a working RTK on PATH or a cached copy. On supported
   hosts it can download and verify the pinned official Apache-2.0 release
   for Windows x64, macOS x64/arm64, or Linux x64/arm64. The cache lives under
   `azskills/rtk` in `%LOCALAPPDATA%`, `~/Library/Caches`, or
   `$XDG_CACHE_HOME` (default `~/.cache`) respectively. Setup preserves existing RTK,
   shell PATH, and Codex settings. If `gh` lacks authentication, run
   `gh auth login` before retrying. Keep exact output, mutations,
   remote Git operations, and approval-sensitive commands on normal approved
   `git`/`gh`/PowerShell paths. Never wrap a rejected command to avoid approval.
2. In a fresh Codex session, check for one Context Mode MCP server. Invoke
   `ctx_stats`, then index and search a harmless local fixture containing a
   distinctive word. Context Mode's code-execution tools run with host access;
   their output routing is not OS isolation. Review separate approvals and do
   not use them to reroute denied or sensitive operations. Normal `ctx_stats`
   is local; other upstream tools (URL indexing and update checks) may connect
   to the network when invoked. If the MCP server cannot start, check
   `node --version` and `node -e "require('node:sqlite')"` in the host environment.
   Make Node 24.15+ with SQLite available on PATH and restart Codex.
3. Use the `tokeneconomizer` skill or run
   `node <installed-plugin-root>/scripts/run.mjs status` from the repo. Start a
   session, make a harmless tool call, and close it to allow the upstream
   background fold to finish. It reads Codex session traces and stores derived
   facts and accounting in `~/.azskills-tokeneconomizer` (override with
   `AZSKILLS_TE_HOME`). Treat both that state and Context Mode's project index
   as private. Upstream TokenEconomizer's separate state is not migrated.

RTK summarizes at the command, Context Mode indexes/retrieves large data, and
TokenEconomizer learns from session events. Use one lossy preview per output;
observation and indexing of its original may follow that preview. The combination
needs no hook order: RTK never rewrites; TokenEconomizer's per-tool observer never blocks or continues
`Stop`, and never changes the tool catalog. Its profile enforces `envfacts` and
turns off automatic pruning, the loop judge, feedback prompts, model side calls,
repomap, and history import. Those upstream features are not supported by the
AzSkills profile. The enabled features need no npm or pip packages. If Python
is unavailable, the launcher skips the hook and prints its Python requirement.

To roll back, run `codex plugin remove <plugin>@azskills` and restart Codex.
Uninstalling leaves existing RTK installations, the
AzSkills RTK cache, and the other tools' local data in place. You can remove
an unused AzSkills RTK version from the cache separately.

## Daily upstream review

The workflow runs daily at 04:23 UTC and can run manually. It uses the existing
read-only GitHub Actions token and `gh api`, never writes to a branch, and never
executes the downloaded candidates. Download its `codex-upstream-candidates`
artifact and inspect `report.json` for repository, old/new revision, and paths.
To repeat locally with an authenticated `gh`:

```powershell
node src/sync-codex-upstreams.ts --output <fresh-candidate-directory>
```

Headroom is version-pinned separately in its launcher. To include real local
compression and recovery in the integration test, set `$env:AZSKILLS_HEADROOM_LIVE='1'`.
The three snapshot plugins' `upstream/` locks record reviewed blob IDs. Only
the pinned runtime paths can produce candidate files. Missing/new files in the
watched namespaces, license or hook/manifest changes, symlink/mode changes,
conflicting filenames, or modified local vendored bytes fail the job. RTK is
monitor-only; the workflow does not download or replace binaries. Unrelated
upstream changes do not cause republishing. Context Mode tracks its Codex bundle
on `main`, TokenEconomizer its Codex contract and Python core on `main`, and RTK
its Codex initializer contract on `develop`.

An update is not published just because the workflow succeeded. Review source
and runtime changes before copying only listed candidate files and the associated
lock into the corresponding plugin. For drift, inspect the indicated paths and
update the reviewed policy, lock, and local adapter together in a human-reviewed
change. Bump the affected catalog/plugin version, regenerate the repository
marketplace, and run the tests below. Never copy a candidate over local adapter
files or change licenses without review.

```powershell
npm run test:codex-integrations
npm run typecheck
npm run validate
npm run test
npm run test:engineering
```
