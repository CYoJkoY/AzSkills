# Pi as a first-class host: adapter design

Status: implemented in the same change set. Evidence date 2026-11-30.
Contract checked against `https://pi.dev/docs/latest` (pages: `packages`,
`skills`, `prompt-templates`, `security`, `settings`, `cli`) **and against the
`pi` 1.7.0 executable installed on this machine**. Where the two disagree the
executable wins, because that is what users run. The install, list, live
session and remove steps below are measured, not quoted: `npm run verify:pi`
runs them against the built package in a throwaway `--agent-dir`. It reads this
machine's credentials only to authenticate in isolation, never writes them, and
hashes `settings.json`, `auth.json` and `mcp.json` before and after to prove that;
the committed transcript is `docs/evidence/pi-e2e.txt`.

The document separates three registers:

* **Repo** - read from this checkout, with `file:line`.
* **Official** - written in pi.dev documentation on the date above.
* **Inferred** - reasoning that still needs confirmation (marked 待确认).

## 1. Current-state re-verification

| # | Fact | Evidence | Verdict |
| :-- | :--- | :--- | :--- |
| 1 | Canonical source layer is `skills.json` plus `tools/catalog/plugins.json` (10 plugins, schemaVersion 1) and `skills/modules/*.md`. | `skills.json:1`, `tools/catalog/plugins.json:2`, `tools/catalog/plugins.json:11` | Repo |
| 2 | Codex projection is `.agents/plugins/marketplace.json` plus one `.codex-plugin/plugin.json` per plugin plus `plugins/codex-plugin/hooks/*.json`. | `.agents/plugins/marketplace.json:1`, `src/package-plugin.ts:237` | Repo |
| 3 | Host projections are Codex, the Pi skill folder, the Pi package, and the MCP server. The former second-host projection was removed with the Claude compatibility work. | `src/package-plugin.ts`, `src/package-pi.ts`, `src/install-skills.ts` | Repo |
| 4 | Skill-folder projection calls `buildPlugin(root, id, dest, 'skill')` and writes schema 4 manifests with `lastRun` snapshots and sibling backups. | `src/install-skills.ts:217`, `:43`, `:292` | Repo |
| 5 | MCP projection is `src/azskills-mcp.ts` (stdio, server `azskills`, actions catalog/entry/route/plugin/module/file). | `src/azskills-mcp.ts:112` | Repo |
| 6 | `tools/integrations/tools.json` has 29 tools; `pi` uses `mechanism=shared-skills`, `target=.pi/skills`, `userTarget=~/.pi/agent/skills`, third-party source, 3 verification stages. | `tools/integrations/tools.json:175`-`:190` | Repo |
| 7 | The Pi source is the third-party `vercel-labs/skills` agents file, and the shared `.agents/skills` path is used by OMP, omo, and Gentle Shell, which is why the Pi entry no longer points at it. | `tools/integrations/tools.json:180`, `:195`, `:399`, `:467` | Repo |
| 8 | `tools/integrations/README.md` and `tools/integrations/guides/*.md` are generated; native-skills and shared-skills share one template that points hooks back at the Codex marketplace. | `src/generate-integrations.ts:90`, `:105` | Repo |
| 9 | `validate-integrations.ts` pins 29 expected names, the 6 mechanisms, the 3 automations, 2 detections, 3 verification stages, `configTarget === null`, https sources, guide presence, and re-runs the generator check. | `src/validate-integrations.ts:11`-`:52` | Repo |
| 10 | `IntegrationMechanism` is a 6-literal union; `configTarget` is typed as `null`. | `src/types.ts:60`, `:81` | Repo |
| 11 | `managed()` accepts native-skills and shared-skills, targets resolve from `--project`/`~/`, and `selection()` prints the Codex-only standalone hint. | `src/install-skills.ts:348`, `:349`, `:310` | Repo |
| 12 | Catalog has 6 module plugins and 4 standalone plugins. | `tools/catalog/plugins.json:11`, `:43`, `:72`, `:245`, `:269` | Repo |
| 13 | `check-marketplace.ts` validates the committed `dist/azskills-marketplace` manifests, versions, and icon fingerprints. | `src/check-marketplace.ts:17`, `:43` | Repo |
| 14 | `scripts.validate` chains 9 validators and `scripts.test` chains ~25 suites. | `package.json:8`, `:9` | Repo |

Correction to the brief: the registry holds 29 tools, not 30
(`tools/integrations/tools.json`, counted from `tools.length`).

## 2. Contract extraction: host-neutral layer vs host projection

Host-neutral inputs (never rewritten by this change):

* `skills.json` - module ids, canonical paths, aliases, version.
* `tools/catalog/plugins.json` - plugin id, kind, version, description, icon,
  modules, hooks and `extra` paths.
* `skills/modules/*.md` - contract prose and frontmatter.
* Plugin resource directories - `references/`, `scripts/`, `assets/` below each plugin.

Projection interfaces (the only translation points):

| Projection | Interface | Config key / file | Output contract | Lifecycle |
| :--- | :--- | :--- | :--- | :--- |
| Codex | `package-plugin.ts` + `plugins/codex-plugin/hooks/*.json` | `.codex-plugin/plugin.json`, `.agents/plugins/marketplace.json` | Marketplace tree under `dist/azskills-marketplace` | add / upgrade / remove through `codex plugin marketplace` |
| Skill folder | `install-skills.ts` + `buildPlugin(..., 'skill')` | `.azskills-manifest.json` (schema 4) | `<root>/<id>/SKILL.md` + closure | install / verify / uninstall / rollback |
| MCP | `azskills-mcp.ts` | client MCP settings (manual) | stdio server `azskills` | client-driven |
| Pi skills | `install-skills.ts` with the Pi target | `.azskills-manifest.json` (schema 4) | `<skills-root>/<id>/SKILL.md` + closure | same as skill folder |
| Pi package | `package-pi.ts` | `package.json` `pi` key | `dist/azskills-pi` package with `extensions/`, `skills/`, `prompts/` | `pi install` / `pi list` / `pi remove` / `pi update --extensions` |

Pi keeps the same neutrality contract: the installer writes files and a
schema 4 manifest, never `settings.json`, `trust.json`, or `auth.json`.

## 3. Capability matrix

| Dimension | Codex | Pi (skills) | Pi (extensions) |
| :--- | :--- | :--- | :--- |
| Install 6 workflow plugins | native (marketplace) | native (`.pi/skills` or package) | native |
| Install 4 standalone plugins | native (marketplace, hooks + MCP) | the skill ships and Pi discovers it, but no hook and no MCP entry travel with it | supported: hook parity via extensions and the skill in the same package; MCP entry stays manual via `pi mcp add` |
| Skill directory and scope | native | native (`.pi/skills`, `~/.pi/agent/skills`) | native |
| Reference closure | native | native (same builder) | native |
| Router frontmatter (name/description, ASCII, 320 chars) | native | native | native |
| Automatic description matching | native | native (Pi advertises name + description) | native |
| Legacy aliases | prompt and issue vocabulary | same (no extra install entry) | same |
| Prompt templates | partial (skills only) | partial (generated `prompts/<id>.md`, flat, `$@`) | partial |
| Extension | native | none by default | native (one `extensions/<plugin>.ts` per plugin) |
| Hooks: UserPromptSubmit pointers (visual and ScriptCat intents) | native | unsupported (no automatic pointer; name the skill) | native (extension registers the pointer) |
| Hooks: PreToolUse guards (PowerShell 7, Godot write) | native | unsupported (guards are not enforced) | native (extension registers the guard) |
| Hooks: delivery-loop state guard, dead-loop restart, goal continuation | native | unsupported (loop safety is lost) | native (extension registers the guard) |
| Project trust | n/a | native: `.pi/skills` loads only after trust; installer prints the step and never grants it | same |
| Permissions and approval | host-native | host-native | host-native (extensions run with the Pi process permissions; documented before install) |
| Package distribution | marketplace + zips | native (`dist/azskills-pi` Pi package) | same package, now carrying `extensions/` |
| Host-only tools and commands | none (hooks answer) | none | `azskills_route` maps a request to its workflow, `azskills_skills` lists what the package shipped, `azskills_apply` loads the matching workflow's own text in one call and refuses to guess below its confidence floor, and `/azskills` answers the first two from the prompt line |
| Reproducible build | `package-plugin.ts --refresh` | `npm run build:pi`; two builds of the same sources are byte-identical, asserted in `npm run check` | same build, and `npm run verify:pi` builds before it installs |
| Plugin marketplace equivalent | native | unsupported; replaced by Pi Package + `pi install/list/remove/update --extensions` | same |
| Install / discover / update / uninstall | native | native for skills and packages | same |
| Idempotent schema 4 manifest and rollback | n/a | native (unchanged semantics) | same |
| Verification and observability | `codex` hooks and marketplace checks | `--verify` compares installed tree to build | `--verify` plus `pi list`, extension load test, and `pi --print` smoke |
| Node version | 22.18+ | untouched (`engines` unchanged) | untouched |
| Platform differences | Windows/macOS/Linux | `~` expansion and path separators handled by the installer | same, and `.pi/skills` is path-separator safe |

## 4. Options considered

### Proactive invocation: which channel reaches the model

Codex answers "which workflow is this?" in a hook, on the user's turn, without the
model having to request anything. Pi has no `UserPromptSubmit`, so the equivalent
has to be a tool — and a tool the model never considers does not exist. Three
channels decide whether it is considered, and only the last two reach a task that
never mentions AzSkills:

* `description` — read once the model is already looking at the tool list.
* `promptSnippet` — one line in the `<tools>` section of the default system prompt.
* `promptGuidelines` — bullets appended to the `<rules>` section while the tool is
  active. Pi appends them flat, with no tool-name prefix, so every bullet names its
  own tool or it is unusable.

Wording is the whole mechanism. A guideline that describes the tool ("use
`azskills_route` when the user asks which AzSkills skill fits") fires only on
AzSkills questions. Naming the tasks the workflows cover fires on the work itself.

The sentence is not written beside the evidence, it is built from it. The list of
covered families lives in `src/workflow-families.ts`, one row per family with a
request in that family's own words and the workflow that must answer it; the
guideline is `workflowFamilyList()` interpolated into one bullet. Each row must
clear `WORKFLOW_CONFIDENCE` through the real tool, which `src/routing-confidence.ts`
enforces in `npm run check`, and the extension tests drive every row through
`azskills_apply`. A family cannot be promised without loading.

Two things stay out of that table, and the guideline says so. Chrome extensions are
not a workflow this package ships — the pinned third-party `modern-web-guidance`
extension owns that work — and an earlier revision named it anyway, sending the
model to a tool that could not help. Design, localization, visual asset and stack
work do exist but their requests match loosely (3 to 5), so they are routed first
and loaded by name: `azskills_route` is a map, and a map that shows a weak guess
costs one glance, while a contract that arrives wrong is followed.

The second half of the problem is cost. Routing alone leaves a two-step path
(route, then open the file), and a two-step path is what a model skips mid-task.
`azskills_apply` therefore routes and reads the contract in one call. It reads the
module file instead of the plugin index, because that index says, in its own
words, not to act from it alone; `skills/modules/*.md` ships in the package for
exactly this reason. A long contract is cut at a named boundary, never silently.

The third half is precision. Routing stays permissive, because `azskills_route` is
a map and a weak guess there costs one glance. Loading is the opposite trade: the
answer becomes instructions, so a wrong match is worse than no match. Module ids
contain ordinary words, and unrelated requests reach the floor of 5 on them —
`fix a bug in a Python script` scores 5 on `scriptcat-userscript` through *script*,
and `deploy the app to production` scores 4 on `remotion-production` through
*production*. `azskills_apply` therefore hands over a contract only at
`WORKFLOW_CONFIDENCE` (6) or above; below it, it reports the score, lists the
candidates, and says how to load one. `src/routing-confidence.ts` prints that
measurement against the live catalogue, keeps the unrelated set below the floor,
and fails if a covered request reaches the wrong workflow. A vague request still
has a precise way forward: `workflow` on `azskills_apply` loads one by name.

### L2 delivery channel

1. **New `src/package-pi.ts` writing `dist/azskills-pi`** (chosen).
   Keeps the Codex marketplace builder untouched, reuses `buildPlugin`,
   and lets the package shape follow Pi conventions independently.
2. **`package-plugin.ts --pi` flag** (rejected). It would entangle the
   marketplace build with a second output layout and risk the committed
   `dist/azskills-marketplace` contract and `check-marketplace.ts`.
3. **Publish to npm first** (deferred). Publishing is an external action
   that needs explicit authorization, so the repository ships a local
   package and documents `pi install ./dist/azskills-pi`.

### L3 hook equivalence per hook

Every Codex hook has a Pi extension counterpart. The extension registers the
same behavior through the Pi extension API, so a user who installs the Pi
package gets hook parity instead of losing guards.

| Hook | Pi equivalent | Verdict |
| :--- | :--- | :--- |
| `UserPromptSubmit` visual-intent | `src/pi-extensions/engineering.ts` registers a prompt-submit handler | supported |
| `UserPromptSubmit` scriptcat-intent | `src/pi-extensions/scriptcat-mod-dev.ts` registers a prompt-submit handler | supported |
| `PreToolUse` PowerShell 7 guard | `src/pi-extensions/engineering.ts` registers a tool-call guard | supported |
| Godot 3.x write guard | `src/pi-extensions/godot-3-dev.ts` registers a tool-call guard | supported |
| delivery-loop state guard / dead-loop restart / goal continuation | `src/pi-extensions/delivery-loop.ts` registers the guard and continuation | supported |
| Taste steering on session start | `src/pi-extensions/engineering.ts` plus the skill context | supported |

Reasoning: Pi extensions run with the full permissions of the Pi process and
may override built-in tools. The package therefore ships one reviewed
extension per plugin, each written in TypeScript and covered by a test, and the
guide states that installing the package grants those permissions. Users who do
not want the hook layer install the skills-only channel instead
(`install-skills.ts --tool pi`), which carries no extension.

#### L3 status: implemented

Each extension is a thin adapter, not a second implementation of the guards. It
imports the host-neutral rules in `src/guards/` directly, translates the Pi event
into the input those functions take, and returns their verdict as a Pi result, so
the PowerShell 7 rule, the Godot checker, the intent pointers and the delivery-loop
guard have exactly one implementation. No extension starts a child process to reach
those rules; `src/pi-extensions/hook-runner.ts` holds the event translation and no
longer executes anything.

| Piece | Path in the repository | Path in the Pi package |
| :--- | :--- | :--- |
| Extension modules | `src/pi-extensions/<plugin>.ts` | `extensions/src/pi-extensions/<plugin>.ts` |
| Discoverable entry points | — (Pi does not load this repository) | `extensions/<plugin>.ts`, one `export { default }` line each |
| Guard, pointer and delivery scripts | `plugins/**` | `extensions/plugins/**`, same repository-relative path |
| Shared runtime imported by a hook | `src/runtime.ts`, `src/types.ts` | `extensions/src/runtime.ts`, `extensions/src/types.ts` |

The packaged copy keeps the repository layout below `extensions/` so a hook's
relative imports and `hookLocation()` resolve without rewriting paths. The entry
points live at the top level because Pi discovers `extensions/*.ts` one level
deep only.

Evidence: `node src/package-pi.ts` reports six extensions, and
`src/test-pi-extensions.ts` loads each one from a freshly built package, asserts
the events it registers, and asserts the guards' answers (a Windows PowerShell
command is blocked, `pwsh` is allowed, a Godot 4.x write is blocked where a
clean 3.x write is allowed, the visual and ScriptCat pointers fire on a
matching prompt, and the delivery prompt carries the output-hygiene rule). The same test checks that the
packaged hook closure is complete.

## 5. Official contract checklist

| Item | Official statement | Source |
| :--- | :--- | :--- |
| User skill location | skills live in the user or project skills directory; `~/.agents/skills` and `.agents/skills` remain supported Agent Skills locations | `skills` page, "Add it to Pi" |
| Project skill location | project resources require project trust | `security`, "Resources protected by project trust" |
| Protected paths | `.pi/settings.json`, `.pi/mcp.json`, `.pi/{extensions,skills,prompts,themes}`, `.pi/SYSTEM.md`, `.pi/APPEND_SYSTEM.md`, project `.agents/skills` | `security` |
| Trust decision order | `--approve`/`--no-approve`, then a `project_trust` extension, then saved `~/.pi/agent/trust.json`, then `defaultProjectTrust` (default `ask`) | `security` |
| Non-interactive modes | print, JSON, and RPC cannot show the trust prompt; `ask`/`never` skip protected resources | `security` |
| Skill format | a directory containing `SKILL.md`; frontmatter `name`, `description`; descriptions drive routing; missing description means not loaded | `skills` |
| Prompt templates | flat Markdown files, filename is the command, `${1:-default}` and `$@` interpolation, discovery is not recursive | `prompt-templates` |
| Package sources | `pi install npm:<pkg>`, `git:<repo>@ref`, a URL, or `./local` | `packages` |
| Package scope | personal installs write `~/.pi/agent/settings.json`; `-l`/`--local` writes `.pi/settings.json`, read only after trust | `packages` |
| Package resources | conventional `extensions/`, `skills/`, `prompts/`, `themes/` or explicit `pi` key paths with globs | `packages` |
| Package management | `pi list`, `pi remove <source>` (`uninstall` alias), `pi update --extensions` | `cli` |
| Settings resource keys | `packages`, `extensions`, `skills`, `prompts`, `themes` (arrays of files or directories) | `settings` |
| Built-in shell tool | Pi exposes `powershell` on Windows and `bash` elsewhere | `cli` |

Measured against the executable on this machine, pi 1.7.0, with
`node tools/verify-pi-integration.ts`:

| Observation | Result |
| :--- | :--- |
| `pi --help` | resolves; documents `--agent-dir <dir>` as "config directory for settings, auth, and resources (overrides `PI_CODING_AGENT_DIR`)", and `install`/`remove`/`uninstall`/`update`/`list`/`config`/`auth`/`mcp` as commands |
| `pi install <local dir> --agent-dir <temp>` | exit 0, reports `Installing …` then `Installed …`, and records the path under `packages` in that directory's `settings.json` |
| `pi list --agent-dir <temp>` | exit 0, prints `User packages:` followed by the installed path |
| `pi --print` with the package installed | loads every installed extension before it looks for a model. Given credentials the session runs: the `azskills_route` tool answers `godot-3-dev` from the packaged catalogue, the guard blocks `cmd /c echo …` with its PowerShell 7 reason, and `pwsh -NoProfile -Command 'Write-Output (1111*9)'` runs and returns `9999` |
| `pi remove <same dir> --agent-dir <temp>` | exit 0, the package disappears from `pi list` and from the settings; an empty `packages: []` array is left behind, which is pi's own convention rather than residue |
| `~/.pi` | read but never written: when `PI_E2E_API_KEY` is unset the script copies `auth.json` and `models.json` into the throwaway directory and copies only the provider and model names into its settings, so no real package entry can leak in; `settings.json`, `auth.json` and `mcp.json` are hashed before and after and must be byte-identical |

The rows above the table remain documentation-sourced where the executable cannot answer:
trust ordering needs an interactive trust prompt, and the package-source forms need a
network fetch. On a machine with no reachable provider the script still installs, loads
and removes the package, reports the three model-level probes as not run, and says so
rather than passing them; the transcript of a full run on this machine is
`docs/evidence/pi-e2e.txt`.

## 6. Risks and pitfalls

1. **Trust-gated directories.** A project `.pi/skills` tree is invisible
   until trust is granted. Mitigation: the guide states the step, and the
   installer never writes `trust.json`.
2. **Silent non-interactive skips.** `-p`, JSON, and RPC runs skip the
   prompt under `ask`/`never`. Mitigation: document `--approve` for
   automated runs.
3. **Extension blast radius.** Extensions run in-process with full
   permissions. Mitigation: ship one reviewed extension per plugin, include the
   full source in the package, state the permission in the README and the guide,
   and keep the skills-only channel free of extensions.
4. **Package scope confusion.** `pi install` without `-l` is personal and
   writes the user settings file. Mitigation: the guide shows both forms
   and warns that the repository never edits settings.
5. **Name collisions.** Pi keeps the first skill of a duplicate name.
   Mitigation: one plugin equals one uniquely named skill directory.
6. **Prompt template discovery is flat.** Nested prompt files are ignored.
   Mitigation: the package writes prompts at the top level only.
7. **Stale `.agents/skills` copies.** Users upgrading from the shared
   directory keep two copies. Mitigation: migration section in the guide;
   nothing is moved or deleted automatically.
8. **A goal-only project settles under Pi.** The Codex stop hook advances the
   goal file before it decides, and that needs git probes and done-when command
   execution. An in-process extension may do neither, so the Pi delivery
   extension passes `goalReason: null` and the ledger rule alone applies: where
   Codex hands the turn back to continue a goal run, Pi lets it settle.
   Mitigation: the boundary is stated in the extension
   (`src/pi-extensions/delivery-loop.ts`) and here rather than papered over; the
   fix is a host-side goal runner, not a weaker rule inside the extension.
9. **Guard evidence could stop at the test boundary.** The packaged extension
   decides exactly as the Codex hook does (19 parity rows, plus the delivery
   rules in `src/test-pi-extensions.ts`). The risk was that this rested on tests
   alone; `npm run verify:pi` closes it by recording a live session where the guard
   blocks `cmd` with its PowerShell 7 reason and lets `pwsh` run, in
   `docs/evidence/pi-e2e.txt`. What remains unmeasured is a machine with no
   reachable provider: there the run reports those probes as not run instead of
   passing them, and the test-level result is all that exists.

## 7. Decision record

| Decision | Alternative | Reason |
| :--- | :--- | :--- |
| Keep `mechanism=shared-skills` and only retarget `target`/`userTarget` | Add a `pi-skills` mechanism | Avoids touching `types.ts`, the validator set, `managed()`, and every generator branch; the installer behaviour is identical |
| Retarget the Pi entry to `.pi/skills` / `~/.pi/agent/skills` | Keep `.agents/skills` as the default | Pi native directories are trust-gated and documented; the compat path still works through `--target` |
| Dedicated `tool.id === 'pi'` generator branch | Extend the generic template with conditionals | The Pi guide needs trust, package, prompt, extension, and MCP boundaries that would bloat every other host's guide |
| Ship one thin Pi extension per plugin that runs the existing hook | Port every hook into a second TypeScript implementation | One implementation keeps Codex and Pi behaviour identical and testable; the extension only translates events |
| Generate prompts from the six module contracts | Hand-written prompts | Keeps a single source of truth and stays inside the 320-char ASCII description budget |
| Local package only, no npm publish | Publish to npm | Publishing requires explicit user authorization |
| Keep `verification` at three stages but rename them | Add a fourth stage | The type and validator fix the tuple at three; the names now reflect the Pi chain |

## 8. Migration from a shared `.agents/skills` install

1. Install into the native directory:
   `node src/install-skills.ts --tool pi --mode project --project <path> --plugin engineering,design`
2. Remove the old managed copy (only AzSkills-owned directories):
   `node src/install-skills.ts --uninstall --target <path>/.agents/skills`
3. Start Pi in the project, grant project trust once (`/trust` or
   `--approve`), and confirm the skills appear.

Nothing is moved automatically, and a user's own files in the shared
directory are never deleted.
