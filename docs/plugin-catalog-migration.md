# Plugin catalog migration

Issue: #85. This document supersedes the single-entry packaging described in
[single entry migration](single-entry-migration.md).

## 7.20.4: the bucket job reuses the open update branch as it stands

The third real run failed at `git rebase`: the fetch was shallow, so the branch
shared no merge base with `main` and every file the two sides had both changed
conflicted. The update branch is only ever ahead of `main` by its manifest
commit, and a pull request can merge while its branch is behind, so the job now
checks the branch out as it stands (`git checkout -B <branch> origin/<branch>`)
and drops the rebase.

## 7.20.3: the bucket job commits to the branch it checked out

The second real run failed at `git commit`: the update leaves its result in the
working tree, and `git switch` refuses to move to the update branch because that
branch already holds a different version of the same manifest. The job now copies
the updated manifests aside, checks out the branch, and restores them before
staging, so reusing the open pull request works whether or not it already carries
the change.

## 7.20.2: the bucket validation gate watches the run it dispatched

The first real run of the daily job opened pull request #159 and then failed at
the validation gate.

- Opening the pull request makes GitHub create a `pull_request` run of the
  validation workflow, and because the pull request is authored by `GITHUB_TOKEN`
  that run is held as `action_required` until a person approves it. The gate took
  the newest run on the branch, which was that held one, so `gh run watch` failed
  while the dispatched run had actually succeeded. The gate now selects the
  `workflow_dispatch` run by its event.
- A rerun against an open update pull request stopped at `git commit` with
  nothing staged, because the branch already carried the change. The job now
  treats the open pull request as the carrier and goes straight to validation and
  merge.

## 7.20.1: the bucket update job can publish its pull request

The daily job shipped in 7.20.0 could not open a pull request or gate its merge
in this repository. Two GitHub Actions rules were unaccounted for, and nothing in
the file could have run.

- A branch pushed with `GITHUB_TOKEN` does not trigger other workflows, so the
  `pull_request` run of the validation workflow never fires for the bot's own
  branch. The job now dispatches `validate-skills.yml` on the branch and waits for
  that run, because `workflow_dispatch` is exempt from the rule. Previously the
  gate was vacuous: `gh pr checks` reports "no checks reported" and exits 0.
- `GITHUB_TOKEN` may only open pull requests while the repository allows Actions
  to create them, which it does not by default. The job prefers a `BUCKET_TOKEN`
  secret when one exists, and otherwise fails at the pull request step with the
  exact `gh api` command that enables the setting, so a run cannot report success
  while publishing nothing.
- `install` and `remove` accept `--local`, which keeps the declaration in the
  project's `.pi/settings.json` instead of editing the personal settings file.

`docs/pi-bucket.md` documents both prerequisites and the dispatch.

## 7.20.0: third-party Pi packages move into a bucket

Nine Pi packages this repository depends on are now recorded as a bucket instead
of being installed ad hoc. `bucket/` holds one manifest per package: the exact
upstream release, its integrity data, the `pi install` source derived from it,
what it provides, and its license. No upstream source is copied into the tree.

- `src/bucket.ts` adds `list`, `info`, `install`, `update`, `remove`, and
  `check`. Installing delegates to `pi install <pinned source>`, so the package
  on disk stays the upstream artifact and Pi's own package directory remains the
  only store.
- `src/validate-bucket.ts` rejects a floating version, a missing integrity
  digest, an install spec that disagrees with its source, a manifest whose file
  name differs from its id, any non-manifest file in `bucket/`, and an id that
  the plugin catalog or the module registry already owns.
- `.github/workflows/update-bucket.yml` resolves every upstream daily, opens a
  pull request for the manifests that moved, and squash merges it once the
  pull request's checks pass. Nothing is pushed to `main`.
- `docs/pi-bucket.md` documents the model, the schema, the commands, and the
  daily job.

Two entries carry a note. `pi-egm` is published as `@tklu/pi-egm`; the scope in
the original request, `@tktlu/pi-egm`, is not registered on npm. `pi-serena` is a
third-party npm package wrapping the Serena MCP server and is unrelated to the
built-in `serena` plugin removed in 7.19.0.

## 7.19.0: the Serena plugin is removed

`serena` is gone from the catalog. It wrapped an upstream MCP server this
repository cannot distribute, so the install always ended with a manual `pi mcp
add` step and a runtime (`uv tool install -p 3.13 serena-agent`) the package
never installs.

- `plugins/serena/` is deleted: the MCP manifest, the icon, the skill, the
  `UserPromptSubmit` pointer and its hook manifest, and the upstream
  GPL-3.0-or-later and MIT license texts the plugin carried.
- The shared guard (`src/guards/serena-intent.ts`), the Pi extension shim
  (`src/pi-extensions/serena.ts`), and `src/test-mcp-intent-hook.ts` are deleted
  with them. The parity, Pi-extension, packager, host-environment, and
  routing-index tests no longer assert its pointer, its skill in the closure, or
  its marketplace entry, and `npm test` no longer runs the removed suite.
- The catalog entry, the root and published marketplace manifests, the
  issue-template options, the integration guides, and the adapter matrix drop
  it, so the catalog lists six workflow modules and three standalone plugins.

The Pi package ships five extensions instead of six. No remaining plugin version
changes.

## 7.18.0: the sctl MCP surface is removed, ScriptCat userscript guidance stays

`scriptcat-mod-dev` (`0.3.0`) drops everything that existed to reach `sctl`
through MCP. The declaration was never used, and it carried a server process, a
reference guide, a guard, and a second vocabulary of command rules that had to
stay in step with the CLI's.

- `.codex-plugin/mcp.json`, the manifest's `mcpServers` key, and the `mcp` and
  `mcp-server` keywords are gone.
- The `sctl` skill and its four reference guides are deleted, so the plugin no
  longer documents the CLI and no longer depends on `sctl` being installed.
- The `PreToolUse` guard (`codex-plugin/hooks/scriptcat-guard.ts` and the shared
  `src/guards/scriptcat-guard.ts`) is deleted with it: every rule in it policed
  either an `sctl` shell command or an `mcp__scriptcat__*` call.
- `scriptcat-userscript` keeps its Skill, references, and checker, and the
  `UserPromptSubmit` pointer still routes userscript work to it. Its edit,
  background, and scheduled-script sections now end by handing the file to the
  user to install and to ScriptCat's own Logs page to verify, because the
  development loop that drove the browser through `sctl` left with the skill.

The plugin now ships one skill, one hook, and no MCP server; the `scriptcat`
server name disappears from the catalog, the guides, and the tests that asserted
the old rules.

## 7.17.0: Claude support removed, repository restructured, Pi extensions added

Every Claude artifact is gone: the `.claude-plugin/` marketplace, the
`.claude/` settings directory, `scripts/claude-plugin.ts`, the Claude guides,
and the `claude-plugin` integration mechanism. Hooks now read only
`PLUGIN_ROOT` and `PLUGIN_DATA`; the `CLAUDE_*` fallbacks were dead once the
second host left.

Entries below that describe releases before 7.17.0 are the historical record of
what those releases did and are left as written.

Repository layout is now five top-level layers: `src/` for build, validation, test
and Pi extension code, `plugins/` for every plugin and its domain directory,
`skills/` for the skill system and the canonical module contracts, `docs/` for the
design records and marketing assets, and `tools/` for the plugin catalog and the
integration registry.

Pi gains `src/pi-extensions/`: one TypeScript extension per plugin that
registers the same guards and pointers the Codex hooks register. Each extension
is a thin adapter: it converts the Pi event into the event the existing hook
reads, runs that hook, and converts the answer back. The guards therefore have a
a single implementation shared by both hosts, and `dist/azskills-pi` ships them
under `extensions/` next to the skills and the prompt templates.

The restructure landed as separate steps that each ran `npm run check`. One step,
the move of `scripts/` to `src/`, left the committed marketplace copy of
`plugins/godot-3-dev/references/mechanical-check.md` naming the old script path
until the following commit rebuilt it, so that single intermediate commit does
not pass the check on its own. Only the final tree is authoritative.

## Why the packaging changed

AzSkills 2.x shipped one `azskills` entry that described eighteen capabilities in
a single sentence and relied on an internal routing table. A shared dispatcher
only activates when a prompt names it or matches that broad description, so many
capabilities were never selected automatically.

3.0.0 turned the repository into a plugin catalog. 4.0.0 flattened overlapping
workflows into fewer canonical modules and made each module an independent
plugin with its own manifest, skill entry, trigger description, and reference
closure. 5.0.0 keeps that independence per task instead of per module.

## 7.15.1: the userscript skill's own tests run in this repository

`scriptcat-mod-dev` (`0.2.1`) ships the two helper tests of
`skills/scriptcat-userscript/scripts/` in a form this repository can actually
run. Upstream authors them against `vitest` and the ScriptCat monorepo's
`@App/pkg/utils/script_compat` alias, so in AzSkills they failed on import and
were never exercised; an agent that tried to run them lost a turn to
`ERR_MODULE_NOT_FOUND`.

- `check.test.mjs` (30 cases) and `stub.test.mjs` (5 cases) keep every upstream
  case but use a 20-line `describe`/`it`/`expect` harness over `node:assert`,
  with no dependency to install.
- The one upstream-only case — parity with `SUPPORTED_GRANTS` — becomes a local
  sanity check that the grant list still carries the core entries the skill
  relies on, and the comment in `check.mjs` now says to re-read the upstream
  file instead of claiming a failing test.
- `npm test` runs both files, so the skill's `check.mjs` and `stub.mjs` are
  gated by CI like the rest of the repository.
- `docs/THIRD_PARTY_NOTICES.md` records the port so the GPL attribution stays
  accurate.
## 7.15.0: the sctl MCP server ships with `scriptcat-mod-dev`

`scriptcat-mod-dev` (`0.2.0`) now declares an MCP server next to its two skills.
`plugins/scriptcat-mod-dev/.codex-plugin/mcp.json` registers one stdio server,
`scriptcat`, whose command is `sctl mcp --name scriptcat-mod-dev`, so the same
daemon the `sctl` skill drives from the shell is also reachable as
`mcp__scriptcat__*` tools. The entry is authored once and projected for both
hosts: Codex reads `.codex-plugin/mcp.json` through the manifest's `mcpServers`
field, and packaging writes Claude Code's `.mcp.json` from the same file.

- The catalog entry carries `mcpServers: ".codex-plugin/mcp.json"`. Without it
  the Claude Code projection is skipped, because packaging follows the catalog
  rather than the plugin manifest.
- The command is `sctl` on `PATH`, and documents an absolute path in the reference for GUI hosts with a
  short `PATH`. No data directory is hard-coded: `SCTL_DATA_DIR` belongs to the
  user's daemon.
- `skills/sctl/references/mcp.md` documents the tool map, `tabId`/`browser`/
  `scriptcat` targeting, the two approval gates, `contentTrust`, error codes,
  troubleshooting and the credential rules. `skills/sctl/SKILL.md` no longer
  says the skill is CLI-only and gains an MCP-or-CLI section.

The `PreToolUse` guard now also polices the MCP surface. It recognises
`mcp__<server>__<tool>` calls for a `scriptcat` server and applies the two rules
that survive the change of surface: a destructive `action` (`history rm/clear`,
`browsing_data clear`, `cookies rm/clear`, `downloads cancel/erase/delete-file`,
`reading_list rm`, `extensions disable`) needs `confirm: true`, the MCP form of
`--yes`; and `page_*`, `debug_*` and `cdp_send` need a `tabId`. `debug_status` is
exempt because listing attached tabs is how an agent discovers an id. Rule 1,
never starting the daemon, has no MCP counterpart: `sctl mcp` never starts it.
The hook manifest gains a second `PreToolUse` group matching
`mcp__*scriptcat*__<known tool>`, and the `UserPromptSubmit` pointer now tells
the agent to prefer the MCP tools when the host lists them and that both
surfaces reach one daemon.

`src/test-package-plugin.ts` stopped requiring every Claude `.mcp.json` to
contain `${CLAUDE_PLUGIN_ROOT}` -- an external command has nothing to resolve --
and instead deep-compares the projection with the translation of the Codex
manifest, then resolves any argument that does name the root variable. The
workflow modules move to `7.15.0`; `delivery-loop`, `godot-3-dev`,
`windhawk-mod-dev` and the pre-existing standalone plugin versions stay put.

## 7.14.0: ScriptCat consolidation and standalone engineering affiliates

Three packaging changes ship together and keep every existing module id and
mode reachable.

### `scriptcat-mod-dev` replaces the `sctl` standalone plugin

`sctl` and the `scriptcat-userscript` skill are two halves of the same ScriptCat
project, so they now ship as one standalone plugin, `scriptcat-mod-dev` (`0.1.0`,
GPL-3.0). It carries two skills under `plugins/scriptcat-mod-dev/skills/`:

- `sctl` — the browser and ScriptCat userscript CLI documentation from
  https://github.com/scriptscat/sctl, with its four reference guides.
- `scriptcat-userscript` — the userscript authoring contract, references, and
  development-loop test helpers from
  https://github.com/scriptscat/scriptcat/tree/main/skills/scriptcat-userscript.

The old `plugins/sctl` plugin is deleted. The two original AzSkills hooks move
to `plugins/scriptcat-mod-dev/codex-plugin/hooks/`: `scriptcat-guard.ts` keeps the
`PreToolUse` guard that blocks unsafe daemon, destructive, and un-targeted
commands, and `scriptcat-intent.ts` is a `UserPromptSubmit` pointer that routes
browser prompts to the `sctl` skill and userscript prompts to the
`scriptcat-userscript` skill, emitting both pointers when a prompt mixes them.

### `godot-3-dev` and `windhawk-mod-dev` become standalone plugins

Both were module plugins bundled with `engineering`. They now ship as standalone
plugins at `plugins/godot-3-dev/` (`1.0.0`) and `plugins/windhawk-mod-dev/`
(`0.1.0`), each with its own `.codex-plugin/plugin.json`, icon, and references.
`godot-3-dev` keeps its `plugins/codex-plugin/hooks/godot-3-dev-hooks.json` guard and
verifier plus its `plugins/godot-3-dev/scripts/` checkers; `windhawk-mod-dev` declares no hooks.

### Catalog shape after 7.14.0

`tools/catalog/plugins.json` now lists six workflow modules and three standalone
plugins (`scriptcat-mod-dev`, `godot-3-dev`, `windhawk-mod-dev`). Each
standalone plugin records `parent: "engineering"` so it stays grouped with the
engineering family without being a member module. `skills.json` drops the
`godot-3-dev` and `windhawk-mod-dev` module entries (sixteen modules remain) and
moves to `7.14.0`.

## Independent plugin versions, the Godot split, Windhawk, and sctl

> Superseded by 7.14.0: `godot-3-dev` and `windhawk-mod-dev` are now standalone
> plugins, and `sctl` is folded into `scriptcat-mod-dev`. This section records the
> earlier state.

Four changes ship together and each keeps the per-plugin boundaries intact.

### Per-plugin independent versions

Every entry in `tools/catalog/plugins.json` carries its own semantic `version`.
`package-plugin.ts` reads `entry.version` when it writes each plugin's Codex and
Claude manifests, and `validate-catalog.ts` rejects a malformed version, so one
plugin can move without republishing the catalog.

`node src/bump-plugin.ts <plugin-id> <major|minor|patch|x.y.z>` rewrites only
that entry, rebuilds only `dist/azskills-marketplace/plugins/<id>` and
`dist/zips/<id>.zip`, then rewrites the two marketplace manifests (which carry
no per-plugin version and are therefore idempotent). Every other plugin keeps
its version, directory, and archive byte for byte. `--dry-run` prints the change
without writing, and `--no-verify` skips the isolated `check-marketplace.ts` and
`test-package-plugin.ts` re-run. `package-plugin.ts --refresh` still rebuilds the
whole catalog for cross-cutting edits that no single plugin owns.

### `godot-3-dev` splits out of `engineering`

`godot-3-dev` was a member module of `engineering`, so a Godot-only edit
republished the runtime, code-style, client-setup, and taste surfaces too.
It is now its own module plugin (`1.0.0`) with a dedicated
`plugins/codex-plugin/hooks/godot-3-dev-hooks.json` carrying the PreToolUse guard and
PostToolUse verifier, the `godot3-guard.ts` handler, the `godot-3-dev/scripts/`
checker and lexical helpers, and its own icon. `engineering` keeps
`architecture`, `az-clean-code`, `tool-integration`, and `taste`, and no longer
declares any Godot hook group. Module id and modes are unchanged, so a request
that names `godot-3-dev` still routes to the owning plugin through the installer
and MCP.

### `windhawk-mod-dev` module

A new `windhawk-mod-dev` module plugin (`0.1.0`) covers authoring, porting, and
reviewing Windhawk C++ mods: the `// ==WindhawkMod==` and
`// ==WindhawkModSettings==` blocks, the `Wh_Mod*` callbacks, the `Wh_` API
surface, function hooks, and process lifetime. It ships three references under
`windhawk-mod-dev/references/` and its own icon, and declares no hooks. The
contract is original AzSkills text informed by Windhawk's public wiki; no
upstream code is vendored. See `docs/THIRD_PARTY_NOTICES.md`.

### `sctl` standalone plugin

The upstream `sctl` browser and ScriptCat userscript CLI
(https://github.com/scriptscat/sctl) is now a `standalone` catalog entry
(`0.1.0`). It copies `plugins/sctl/` as authored, keeps the upstream icon, the
GPL-3.0 license text, one skill entry with four reference guides, and two
original AzSkills hooks: `sctl-guard.ts` (a PreToolUse guard that blocks unsafe
daemon, destructive, and un-targeted commands) and `sctl-intent.ts` (a
UserPromptSubmit pointer to its own skill). It installs only from the
marketplace, because a skills root carries no hook or CLI configuration.

## 6.0.0: writing absorbs resume evidence

`resume-evidence-workflow` was a single-module plugin whose job is writing and
auditing a document against evidence, the same job `writing` already owns. It
now ships inside `writing` as a third member workflow, so one install covers
docs, storefront pages, localization, and resumes. The module keeps its
`career` family and its contract, references, editable HTML asset, and LICENSE;
only the plugin boundary moved.

This is a breaking change to installable IDs: `resume-evidence-workflow` is no
longer a marketplace entry. Install `writing` in its place. The module id and
its modes still route to the owning plugin through the installer and MCP.

Two related proposals were reviewed and decided in the same pass:

- `operations` was not folded into `engineering` in this release. It is the
  opposite of a code style module: `tool-integration` is the client install and
  configuration foundation, and `taste` is a global behavior hook injected at
  SessionStart, UserPromptSubmit, SubagentStart, and PostToolUse. Code taste and
  style already live in `engineering` as the `style` mode of `az-clean-code`.
  This decision was reversed in 7.0.0 at the maintainer's request; see the
  7.0.0 section below.
- `design`, `visual-assets`, and `visual-production` previously declared no
  hooks, so their skills only fired when a prompt matched the plugin
  description. Each now ships a `UserPromptSubmit` hook
  (`plugins/codex-plugin/hooks/visual-intent.ts` plus a per-plugin manifest) that matches
  the prompt against that plugin's keywords and injects `additionalContext`
  pointing at its router skill. Keywords stay specific (interface, design
  system, motion; logo, icon, scientific figure; slide, deck, video, HTML
  report) so an unrelated prompt stays untouched. The keyword sets cover
  English and Chinese, because the requests that miss description matching are
  often written in Chinese. The hook is a prompt-time pointer, not a
  dispatcher: it guarantees the router is surfaced, not that the model obeys
  it. Because hooks only run from a plugin install, these three now need the
  marketplace rather than a bare skill folder to get the pointer.

## 7.0.0: engineering absorbs operations

`operations` was a two-module plugin: `tool-integration` (verified client
install and configuration) and `taste` (GPT with Taste behavior). It now ships
inside `engineering` as two more member workflows, so one install covers the
code work, the client setup that connects it, and the judgment that runs it.

Merging the hook manifests is the substantive change. `engineering` previously
declared only the Godot 3.x write guard. Its manifest now also carries the
`taste` steer on `SessionStart`, `UserPromptSubmit`, and `SubagentStart`, and
the agent-result steer on `PostToolUse` after a completed supported local-agent
wait. The Godot guard and the taste steer share one manifest, one trust review,
and one install; every `command` target resolves through `PLUGIN_ROOT` and is
packaged with the plugin, which the packaging test now asserts.

This is a breaking change to installable IDs: `operations` is no longer a
marketplace entry, and `plugins/codex-plugin/hooks/taste-hooks.json` plus the
`operations` icon are removed. Install `engineering` in place of `operations`.
The `tool-integration` and `taste` module ids and their modes still resolve to
the owning plugin through the installer and MCP. The `operations` family label
in `skills.json` stays as the domain grouping for `tool-integration`, `taste`,
and `delivery-loop`; only the plugin boundary moved. The release is versioned
7.0.0 because an installable plugin id was retired.

## 7.1.0: third-party plugin entries

A plugin authored outside this repository is now an installable catalog entry. It
uses the `standalone` kind, which copies `plugins/<id>/` as authored and only
rewrites the manifest version. A source directory keeps its own icon and manifest
intact, which the module kind cannot do: module plugins are assembled from
canonical module contracts and require a generated SVG icon.

A standalone plugin ships its own icon, one skill that states when and how to use
the tool, and a third-party notice naming the upstream project and the license its
distribution relies on.

This is additive, so the version moves to 7.1.0. The plugin installs only from
the marketplace: `install-skills.ts` writes skill folders without any
configuration of its own, and `buildPlugin` rejects a skill view for standalone
entries.
The packaging test previously asserted the `delivery-loop` hook layout for every
standalone plugin; it now asserts the generic standalone contract instead - a
skill entry, a resolvable `mcpServers` file when the manifest declares one, and
an existing `interface.composerIcon`.

## 7.2.0: delivery loop owns the commit and pull request standard

Installing `delivery-loop` now reads as a standing delegation: issue creation,
branch push, pull request creation, review posting, merge, and branch cleanup run
without a per-action approval question. The guard did not disappear, because it
never asked for permission in the first place; it denies bypasses (a direct
`gh pr merge`, a commit or push on base, a sub-agent spawn), and the documentation
now says so explicitly instead of framing those denials as a request for consent.

The two message standards were prose in `AGENTS.md` and are now enforced code.
`plugins/delivery-loop/scripts/message.ts` validates and builds commit messages and pull
request titles and bodies; `azflow commit` is a new command that refuses an empty
index, refuses a ledger that records no static check, runs the ledger's static
checks before writing anything, constructs the message from the staged diff,
rejects a violation, and commits through stdin so bodies keep LF endings. `azflow
init` records those checks from `--check` or detects the `typecheck` and `lint`
scripts, and `--skip-check` is the only way to commit a red tree, so the bypass is
explicit rather than silent. `azflow pr` derives its title from the branch's
earliest commit, validates an override body against the same rules, posts the
recorded review report as the first comment, and `azflow ship` refreshes the body
from the recorded review before merging.

Rules carried over unchanged: ASCII-only text with printable `0x20`-`0x7E` plus
LF, the Conventional Commits type whitelist, a 50-character header target with a
72 hard ceiling, a lowercase verb subject with no trailing period and no `#<id>`,
the `!` and `BREAKING CHANGE:` pair, one `Refs: #<id>` footer, one reviewable
stage per commit, and no vague subjects. Pull request bodies carry exactly five
H2 sections in fixed order, and a failing body states `Round <N> of 5`, which is
now the repair budget in the scoring policy as well, so the body and the review
loop cannot disagree. The `Permission Notice` text changed because the old
template said the merge was an exclusive human privilege and awaited manual merge;
under the new policy the loop merges once the gates pass, so the notice states the
install-time grant and the completed automated review instead.

Messages stay English even in Chinese conversations, which is why the validators
reject non-ASCII rather than transcribing a translated subject. The release is
minor rather than major: the command surface only grows, the ledger schema and the
nine merge gates are untouched, and `autonomy: "manual"` remains the user's
override for a human ship.

4.0.0 made every module its own installable plugin. That fixed hidden
capabilities, but split closely related work into many tiny entries, so a task
that spans one job (for example architecture plus code style, or design systems
plus interface motion) needed several installs and several description matches.

5.0.0 groups modules into eight task-level workflow plugins. Each group answers
one kind of request, so it stays small enough that grouping never hides a
capability behind an unrelated name. Every workflow plugin ships one router
skill that lists its member contracts, so selecting the plugin exposes each
contract inside it. `delivery-loop` owns the delivery guard, dead-loop restart,
and goal continuation. 7.7.0 adds allowlist auto-approval for repeated reads and
tests plus bounded self-repair, budget extension, and done-when verification for
long goal runs.

| Plugin | Workflows |
| :--- | :--- |
| `engineering` | architecture, az-clean-code, godot-3-dev |
| `design` | design-system, ui-design, style-presets |
| `visual-assets` | logo-generator, photo-abstract-editorial, scientific-figures |
| `visual-production` | frontend-slides, remotion-production |
| `writing` | document-writing, localization |
| `resume-evidence-workflow` | resume-evidence-workflow |
| `operations` | tool-integration, taste |
| `delivery-loop` | delivery-loop |

Merge points live inside a contract as modes, not as extra plugins: code style
is a mode of `az-clean-code`, motion is a branch of `ui-design`, and README plus
Steam Workshop writing are modes of `document-writing`. Each plugin also carries
its own icon and brand color; `src/check-marketplace.ts` rejects a
marketplace whose plugins ship duplicate icons or miss `interface.composerIcon`.

The release is versioned 5.0.0 because plugin IDs changed again. Remove the old
marketplace, add the Git source again, and install the grouped plugins:

```sh
codex plugin marketplace remove azskills
codex plugin marketplace add https://github.com/CYoJkoY/AzSkills.git
codex plugin install engineering@azskills
codex plugin install design@azskills
```

The installer and MCP still accept a module id such as `ui-design`, and resolve
it to the owning plugin, so scripts that name an old module keep working.

## 7.8.0: mod script layout

`godot-3-dev` now mandates a four-block function layout for mod scripts, the
scripts that extend a base game script instead of standing alone. In order: the
native functions copied from the base script in base order, the extension
functions that the native functions call, the method helpers, and the signal
handlers wired to `connect()`. No function from a later block sits above an
earlier block, and every function the mod adds is lowercase snake_case.

Names follow the mod name. `MoreStatsContainer` yields `moresc_*` for extension
functions (the first word in full, then the first letter of each later word),
`msc_*` for methods (every word's first letter), and `msc_on_*` for signal
handlers. Native functions keep their base names and bodies, so a diff against
the base stays readable.

The layout is opt-in and machine-checked. A script marks itself with
`# azskills-mod: MoreStatsContainer` before its first function, or the checker
runs with `--mod <name>` across a project that has no markers; a marker always
wins over the flag. The bundled checker reports `MOD_FUNCTION_ORDER`,
`MOD_FUNCTION_NAME`, and `MOD_MARKER_INVALID`, and marker-free scripts keep
their own conventions. The release is minor: no plugin ID, module id, or mode
changed, so an upgrade only refreshes the checkout and the installed plugin.

## 7.10.0: script sections with dividers

`godot-3-dev` now names the four layers and makes each one visible in the file.
The blocks keep their order but take canonical names, and every non-empty
section opens with its divider line, so a reader finds a function by the shape
of the file instead of scrolling for a name.

| # | Section | Holds | Called by |
| :--- | :--- | :--- | :--- |
| 1 | Extensions | Engine-dispatched virtuals and every base-script function this file overrides | the engine or the base script |
| 2 | Custom | One `<ext>_*` function per insertion point, plus the mod's own feature logic | Extensions |
| 3 | Methods | Reusable helpers and the public API | Custom, Methods, or another script |
| 4 | Signals | Handlers whose only caller is a `connect()` target | a signal |

A function is classified by its caller, in that order: a `connect()` target is
Signals; an engine or base-script entry is Extensions; a reused helper is
Methods; the code an Extensions entry runs is Custom. Section is not topic, so
two functions about one subject split when different callers reach them. This
replaces the earlier `native`/`extension`/`method`/`signal` block names.

The divider is `#`, one space, 42 U+2550 bars, one space, the label, one space,
42 bars, one space, `#`:

```text
# [42 x U+2550] Extensions [42 x U+2550] #
# [42 x U+2550] Custom [42 x U+2550] #
# [42 x U+2550] Methods [42 x U+2550] #
# [42 x U+2550] Signals [42 x U+2550] #
```

Copy the literal lines from
[script layout](../plugins/godot-3-dev/references/script-layout.md); the labels are
plural, and both bars carry 42 characters. Declarations stay above the first
divider, and a `Variables` or `Setters` divider may appear there. A section
with no function is omitted with its divider.

The checker enforces the sections. `MOD_SECTION_MISSING` fires when a marked
script has functions but no canonical divider, `MOD_SECTION_PLACEMENT` when a
function sits under the wrong divider or before the first one,
`MOD_SECTION_ORDER` when the dividers are out of order or repeated,
`MOD_SECTION_FORMAT` when a divider-like comment is not the canonical line
(41 bars, a singular label, a missing ` #`), and `MOD_SECTION_EXTRA` warns when
a non-canonical divider follows a canonical section. `MOD_FUNCTION_ORDER`,
`MOD_FUNCTION_NAME`, and `MOD_MARKER_INVALID` keep their meaning.

Standalone scripts get the same gate without prefixes. `# azskills-layout` on
its own line opts one file in, and `--layout` opts in every reported script
that carries neither marker; a mod marker wins over both, because its gate is
stricter. Only the two ends are decidable there: an engine-dispatched callback
or a function an ancestor script declares is Extensions, and a
`connect("sig", self, "method")` target or a `_on_<words>` name is Signals. A
helper may sit in Custom or Methods, since no prefix says which. The findings
are `SCRIPT_SECTION_MISSING`, `SCRIPT_FUNCTION_UNSECTIONED`,
`SCRIPT_SECTION_PLACEMENT`, `SCRIPT_SECTION_ORDER`, `SCRIPT_SECTION_FORMAT`,
and `SCRIPT_SECTION_EXTRA`. Only `Variables` and `Setters` may banner the
declaration block: a setter body under `Setters` is a declaration rather than a
layer member, so it is not order-checked, while any other banner above
Extensions is reported and a function under it has no section. The fixture
count grows from 47 to 65.

The release is minor: no plugin ID, module id, or mode changed, so an upgrade
only refreshes the checkout and the installed plugin.

## 7.13.0: remove unused modules from the catalog

Two unused surfaces are deleted: the delivery panel and the answer-hygiene
hook.

- The delivery panel, its MCP server, and `azflow panel` are gone. `azflow
  status`, `azflow plan`, and `azflow doctor` already print the same goal,
  ledger, wave, and drift state.
- The `no-think-tags` answer-hygiene hook is gone. `delivery-loop` keeps the
  standing `UserPromptSubmit` output rule, the delivery guard, dead-loop
  restart, and goal continuation.
- Tests, workflow steps, issue templates, and generated guides no longer
  reference the retired modules.

The release is a breaking change to installable IDs: `no-think-tags` is no
longer a marketplace entry. No module id or mode changed.

## 7.12.2: withdraw the sidebar destination and finish host parity

### The sidebar destination is withdrawn

7.12.0 tried to make the delivery panel a pinned sidebar entry by emitting
host-specific metadata: `openai/ui:{entrypoints:[{type:"global"}]}`,
`ui/visibility:["app"]`, the flat `ui/resourceUri` and `ui/visibility` aliases,
`openai/outputTemplate`, plus a tool title and an inline icon.

That was a mistake and it is withdrawn.

- The keys describe one client's private listing rules, not the documented MCP
  contract, so they bought nothing for any other host and risked breaking when
  that client changed.
- A listing declaration never proved the document rendered. The plugin claimed a
  sidebar slot while the actual end-to-end path stayed unverified, which is the
  same gap 7.11.0 already had.
- It also asked the user to spend one of eight pin slots on a panel that a
  plain tool call already returns.

`panelToolMeta()` is back to a single key, `ui.resourceUri`, which says only
"this document renders this result". `PANEL_APP_TITLE` and `PANEL_ICON` are
gone, the tools carry no destination title or icon, and the panel footer no
longer mentions pinning. The panel keeps its light/dark theme and host-context
handling, because those serve the document wherever it renders, not a listing.

### The projection keeps `statusMessage`

7.12.0 and 7.12.1 dropped `statusMessage` from the projected hook files on the
belief that it was a Codex-only field. The hook reference lists it under the
common handler fields, described as a custom spinner message shown while the
hook runs, so dropping it removed a working feature: all seven hook manifests in
the catalog declare one.

`retargetValue()` now rewrites the root variable and nothing else.
`src/test-package-plugin.ts` compares the `statusMessage` values of the
source manifest against the projection, in document order, for every plugin.

### Handlers read whichever host variables exist

The same handler file ships to both hosts, but each host exports its own
variables: `PLUGIN_ROOT` and `PLUGIN_DATA` in Codex, `CLAUDE_PLUGIN_ROOT` and
`CLAUDE_PLUGIN_DATA` in the other. Reading only the Codex pair meant the Godot
guard threw `PLUGIN_ROOT is required` on start, the intent hooks pointed at a
relative skill path, and the session and correction state fell back to the
system temp directory.

- `godot3-guard` and `visual-intent` resolve the plugin root
  from either variable, and the guard's error names both.
- `session-state`, the no-think-tags runtime and the taste steer hook resolve
  the data directory from either variable.
- `azflow review-open` looks in both plugin caches (`CODEX_HOME`, and
  `CLAUDE_CONFIG_DIR` or `~/.claude`) before it warns that EGM is missing.
- `src/test-host-env.ts` runs the hooks with only the second host's pair
  set and asserts the resolved skill paths, the state directory, and that no
  handler refuses to start for a missing Codex variable.

Nothing else changes: no plugin ID, module id, mode, or manifest field moved, so
this is a patch.
## 7.12.1: exec-form hooks in the Claude projection

7.12.0 translated the hook manifest by rewriting the root variable, which left
every handler in shell form: `node "${CLAUDE_PLUGIN_ROOT}/..."`. That string has
to be tokenized by a shell before it runs, and which shell depends on the host:
`sh -c` on macOS and Linux, Git Bash on Windows, or PowerShell when Git Bash is
missing. A Windows host without Git Bash can fail to start the program, and the
failure is silent enough that a hook simply never runs.

- `execFormCommand()` splits `node "<path>"` (with or without trailing
  arguments) into `command: "node"` plus `args: ["<path>", ...]`, the exec form
  the hook reference asks for whenever a handler references a path placeholder.
  No shell is involved, so the path is one argument exactly as written and
  `node` is spawned directly, which works on every platform.
- Codex keeps shell form: its own loader reads the manifest as written, and
  nothing about the Codex side changed.
- `docs/claude-code.md` records the runtime consequence: handlers are
  TypeScript executed through node's type stripping, so the host needs node in
  the `^22.18.0 || >=23.6.0` range that `engines.node` already declares.

The release is a patch: no plugin ID, module id, mode, or manifest field
changed, and an upgrade only refreshes the checkout and the installed plugin.

## 7.12.0: Codex App sidebar destination and Claude plugin marketplace

The sidebar half of this release is withdrawn in 7.12.2. The Claude projection
below stands.

7.11.0 served the delivery-loop panel as an MCP tool with a `ui://` resource and
called that a side panel. It was not one. A host renders a tool result; it does
not list a plugin in its own sidebar unless the plugin says it wants a
destination. The result was a panel reachable only by calling a tool by name,
which is the opposite of a panel you glance at.

- `panelToolMeta()` returns the five metadata keys the Codex App and its MCP
  host look for: `ui` with `visibility:["app"]`, the flat `ui/resourceUri` and
  `ui/visibility` aliases, `openai/outputTemplate`, and
  `openai/ui:{entrypoints:[{type:"global"}]}`. The entrypoint is what makes the
  plugin a sidebar destination instead of a tool.
- The tool carries `title: "AzFlow"` and an inline SVG icon, and the panel ships
  a light theme with a dark override driven by host context, tuned for a narrow
  sidebar.
- A local plugin installs with `visibleByDefault: false`, so the panel does not
  take a pin slot on its own; the panel footer tells the user to pin it once.
  Pins are capped per user, so claiming one silently would be hostile.
- `scripts/claude-plugin.ts` projects every built plugin onto the Claude plugin
  format: a metadata-only `.claude-plugin/plugin.json` read back from the Codex
  manifest, `hooks/hooks.json` with `${PLUGIN_ROOT}` rewritten to
  `${CLAUDE_PLUGIN_ROOT}` and the `statusMessage` field dropped (restored in 7.12.2), and
  `.mcp.json` for bundled servers.
- `publishClaudeMarketplace` writes `.claude-plugin/marketplace.json` at the
  repository root and inside a built marketplace, with sources relative to the
  manifest directory and checked for containment.
- `integrations` gains a `claude-plugin` mechanism, and the Claude guide now
  installs from a marketplace instead of copying skill folders.

The release is minor: no plugin ID, module id, or mode changed. A plugin now
ships two manifests, and the sidebar entry needs one pin to appear.

## 7.11.0: delivery-loop continuity and side panel

`delivery-loop` now treats the quiet failures of an unattended run as first-class
state instead of surprises. A network drop, a cancelled turn, a lease that
expires mid-task, a commit with no message, and a goal that reports complete
while ledger work is still open each leave the goal, the ledger, and the
worktrees disagreeing.

- `src/continuity.ts` is pure: it reads the goal status, the ledger, and the
  worktree directory names and reports `interrupted-task`, `merged-issue-open`,
  `goal-complete-work-open`, `goal-active-work-done`, and `orphan-worktree`.
- `azflow doctor` gains a `continuity` gate, and the `SessionStart` hook injects
  the findings so a restarted session re-grounds instead of starting new work.
- A goal that reports complete while ledger work is open reopens once, bounded
  per goal, so "done" cannot hide an unmerged task.
- A commit with a blank message is refused before it lands, and the delivery
  guard now auto-approves delete commands while refusing only a whole-volume or
  home-directory target.
- Performance is a stated priority: an equally correct cheaper design wins, and a
  check that costs more than the failure it prevents is dropped and named in the
  change summary.

The panel makes the same state visible. `src/panel.ts` joins the goal, the
ledger, the wave plan, the blocked list, and the drift findings into one
snapshot, validates configuration patches strictly, and renders a self-contained
HTML page. `src/azflow-panel.ts` serves it over MCP as `azflow_panel` and
`azflow_config` with `ui://azflow/panel.html` and `azflow://snapshot` resources,
started from the bundled `plugins/delivery-loop/mcp.json` at `${PLUGIN_ROOT}`. The same
data is reachable without a host: `azflow panel` writes `.azflow/panel.html` or
prints JSON, and `azflow config show|keys|set` edits the configuration through the
ledger lock. Live sidebar rendering needs an installed client; the snapshot,
patch validation, and HTML are unit tested.

The release is minor: no plugin ID, module id, or mode changed, so an upgrade
only refreshes the checkout and the installed plugin.

## 5.0.0: task-level plugins
4.0.0 made every module its own installable plugin. That fixed hidden
capabilities, but split closely related work into many tiny entries, so a task
that spans one job (for example architecture plus code style, or design systems
plus interface motion) needed several installs and several description matches.

5.0.0 groups modules into eight task-level workflow plugins. Each group answers
one kind of request, so it stays small enough that grouping never hides a
capability again:

| Plugin | Workflows |
| :--- | :--- |
| `engineering` | architecture, az-clean-code, godot-3-dev |
| `design` | design-system, ui-design, style-presets |
| `visual-assets` | logo-generator, photo-abstract-editorial, scientific-figures |
| `visual-production` | frontend-slides, remotion-production |
| `writing` | document-writing, localization |
| `resume-evidence-workflow` | resume-evidence-workflow |
| `operations` | tool-integration, taste |
| `delivery-loop` | delivery-loop |

Merge points live inside a contract as modes, not as extra plugins: code style
is a mode of `az-clean-code`, motion is a branch of `ui-design`, and README plus
Steam Workshop writing are modes of `document-writing`. Each plugin also carries
its own icon and brand color; `src/check-marketplace.ts` rejects a
marketplace whose plugins ship duplicate icons or miss `interface.composerIcon`.

The release is versioned 5.0.0 because plugin IDs changed again. Remove the old
marketplace, add the Git source again, and install the grouped plugins:

```sh
codex plugin marketplace remove azskills
codex plugin marketplace add https://github.com/CYoJkoY/AzSkills.git
codex plugin install engineering@azskills
codex plugin install design@azskills
```

The installer and MCP still accept a module id such as `ui-design`, and resolve
it to the owning plugin, so scripts that name an old module keep working.

## Upgrading from 4.0.0

4.0.0 installable IDs map to 5.0.0 owners as follows. Install the owner, then
uninstall the replaced entry:

| 4.0.0 plugin | 5.0.0 plugin |
| :--- | :--- |
| `architecture`, `az-clean-code` | `engineering` |
| `design-system`, `ui-design`, `style-presets` | `design` |
| `logo-generator`, `photo-abstract-editorial`, `scientific-figures` | `visual-assets` |
| `frontend-slides`, `remotion-production` | `visual-production` |
| `document-writing`, `localization` | `writing` |
| `resume-evidence-workflow` | `writing` |
| `tool-integration`, `taste` | `engineering` |
| none (new in 5.0.0) | `delivery-loop` |
| `godot-3-dev` | `engineering` |
| `no-think-tags` | folded into `delivery-loop` |

`empty-reply` is retired in this release. Its Stop hook fired after any turn
without visible text, which is normal inside goal mode, so the injected
"continue" message interrupted goal runs instead of helping them. Answer
hygiene moved to `delivery-loop` at that time; 7.6.4 dropped the reasoning-tag
correction there too, because a blocked re-send could not recall text that had
already streamed and the retry cost more than the leak. 7.9.0 brings the guard
back with that lesson applied: it still cannot recall streamed text, so instead
of pretending to, it states the rule before the first message, nudges once per
leak mid-turn, and spends at most one re-send on the final reply.

Removed module IDs such as `ui-motion`, `readme-craft`, and `steam-mod-page`
remain only as routing aliases in `skills.json`. They resolve for the installer
and MCP, but they are not marketplace entries.

To roll back, remove the marketplace and add the previous marketplace source.
Aliases continue to work for the installer and MCP routing, but they do not
recreate removed installable plugin IDs.

## Catalog registry

| File | Role |
| :--- | :--- |
| `tools/catalog/plugins.json` | Distribution registry: plugin ids, kinds, sources, categories, capabilities, and hook manifests |
| `skills.json` | Canonical module and alias source; unchanged schema 2 |
| `SKILL.md` | Catalog index that lists every plugin and the install entry points |

Every plugin in `tools/catalog/plugins.json` is one installable marketplace entry.
Workflow plugins list their member modules and share one reference closure; the
hook code ships inside the workflow plugin that owns it, so `delivery-loop`
carries its Stop hook as ordinary plugin files rather than as a second entry.

## Package layout

`node src/package-plugin.ts --output <dir>` writes:

```text
<dir>/azskills-marketplace/.agents/plugins/marketplace.json
<dir>/azskills-marketplace/plugins/<id>/.codex-plugin/plugin.json
<dir>/azskills-marketplace/plugins/<id>/skills/<id>/SKILL.md
<dir>/azskills-marketplace/plugins/<id>/skills/modules/<member>.md
<dir>/zips/<id>.zip
```

Bundles preserve repository-relative depth, so a contract that links
`../../SKILL-SYSTEM.md` still resolves inside the package. Archives are
deterministic.

The repository also publishes this built marketplace at
`dist/azskills-marketplace/` and tracks `.agents/plugins/marketplace.json` at
the root with plugin paths that point into that directory. This makes the Git
URL directly consumable by Codex without first cloning and building locally.
`src/check-marketplace.ts` verifies the published catalog against
`tools/catalog/plugins.json`.

## Installer

The installer manifest moves to schema 4 and records `plugins: string[]`.
Schemas 1 (`paths`), 2, and 3 (`skills`) are read and migrated, including the
former single `azskills` directory and the old in-root backup directory.

```sh
node src/install-skills.ts --tool codex --plugin engineering,design --yes
node src/install-skills.ts --tool codex --all-plugins --yes
node src/install-skills.ts --verify --target /path/to/skills
node src/install-skills.ts --rollback --target /path/to/skills --yes
node src/install-skills.ts --uninstall --target /path/to/skills --yes
```

Skills roots receive one directory per selected workflow plugin. A skills root
carries no hooks, so install `delivery-loop` through the Codex plugin
marketplace when its guard, dead-loop restart, and goal continuation are wanted, because that
behavior depends on hook trust, not skill discovery. `--skills` stays a legacy
alias for `--plugin`. Selecting a member module id such as `ui-design` installs
its owning plugin (`design`) exactly once.

## Hooks

The shared routing and session hooks are gone; each plugin ships its own
manifest. `engineering` carries only the GPT with Taste steering (SessionStart,
UserPromptSubmit, SubagentStart, and the agent-result PostToolUse steer).
`godot-3-dev` carries its own PreToolUse/PostToolUse write guard and verifier.
`delivery-loop` carries the delivery-state guard, the dead-loop restart, and
the goal-run continuation; since 7.7.0 the guard also auto-approves repeated
reads, tests, a goal's own `--allow` patterns, and a bounded push of the goal's
own task branch, while base-branch writes, force or tag pushes, and a manual
merge still go through the deny rules; the Stop hook repairs a stalled run
within bounds. `sctl` carries a `PreToolUse` guard and a `UserPromptSubmit`
pointer.
`design`, `visual-assets`, and `visual-production` carry the `UserPromptSubmit`
visual-intent pointer to their router skill.

## MCP

`src/azskills-mcp.ts` exposes `azskills://catalog` and
`azskills://plugins/<id>[/<path>]`. Actions are `catalog`, `entry`, `plugin`,
`route`, `module`, and `file`.

## Verification

```sh
npm run typecheck
npm run validate
npm run test
```

The suite proves plugin parity with the module registry, self-contained bundles,
deterministic archives, per-plugin installation with rollback, hook behavior for
the delivery-loop guard, the dead-loop restart, and the goal continuation, and
MCP catalog access.
Client discovery and invocation still require a connected client and are
reported separately.

## Rollback

Repository rollback uses the task commits; no history rewrite or release is part
of this change. Installed copies roll back with the installer snapshot recorded
in the schema 4 manifest.
