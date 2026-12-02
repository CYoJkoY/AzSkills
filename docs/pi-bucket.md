# The Pi package bucket

AzSkills ships its own plugins. This bucket does not: it records which third-party
Pi Coding Agent packages this machine trusts, at which exact version, and what
`pi` does when it installs one. The shape follows a Scoop bucket — a directory of
manifests that point at upstream releases, with no upstream source copied into
this repository.

- Manifests live in `bucket/<id>.json`.
- `node src/bucket.ts` reads them: `list`, `info`, `install`, `update`, `remove`.
- `node src/validate-bucket.ts` checks every manifest against the schema below.
- `.github/workflows/update-bucket.yml` re-resolves upstream versions daily and
  opens a pull request when one moved.

## What a manifest is not

A manifest is not a vendored copy and not a fork. `bucket/` holds nine JSON files
and nothing else. Installing runs the upstream installer (`pi install`) with the
source string the manifest already pinned, so the package that lands on disk is
the upstream artifact, verified by its own integrity data.

## Manifest schema

```json
{
  "schemaVersion": 1,
  "id": "context-mode",
  "displayName": "context-mode",
  "description": "Keeps large tool output out of the conversation.",
  "source": {
    "type": "npm",
    "package": "context-mode",
    "version": "2.2.4",
    "tarball": "https://registry.npmjs.org/context-mode/-/context-mode-2.2.4.tgz",
    "integrity": "sha512-/1qxpxGH412BjqXIQAFxq6tUs7d2r6l114t88ByezIlB6GhvCncnrdCrtpXO+WSz4ZNuoySUgzZV/genvAJS9g=="
  },
  "install": {
    "command": "pi",
    "spec": "npm:context-mode@2.2.4"
  },
  "provides": ["extensions", "skills"],
  "category": "context",
  "license": "Elastic-2.0",
  "upstream": "https://github.com/mksglu/context-mode",
  "verifiedAt": "2026-12-02",
  "notes": ""
}
```

| Field | Meaning |
| --- | --- |
| `schemaVersion` | Always `1`. A future shape change bumps it. |
| `id` | Stable bucket name, `[a-z0-9][a-z0-9-]*`. Unique across the bucket and disjoint from the plugin catalog and the module registry. |
| `displayName`, `description` | One line each, shown by `list` and `info`. |
| `source.type` | `npm` or `git`. Decides how the updater resolves a new version. |
| `source.package` | npm package name. npm manifests only. |
| `source.repository` | `owner/repo` on GitHub. git manifests only. |
| `source.version` | Exact version. Never `latest`, never a range. |
| `source.ref` | Git-only: the tag the version came from, for readability. |
| `source.commit` | Git-only: the commit the tag resolved to. This is the pinned ref. |
| `source.tarball`, `source.integrity` | npm-only: the artifact the version points at, and its `sha512` SRI digest. |
| `install.spec` | The exact string handed to `pi install`, derived from `source`. |
| `provides` | Any of `extensions`, `skills`, `prompts`, `themes`, `mcp`. |
| `category` | One of `code`, `context`, `guard`, `reference`, `web`, `workflow`. The panel renders one tab per value, so the list is closed: a typo would open an empty tab. |
| `license` | SPDX identifier from the package manifest. |
| `upstream` | Human-facing project URL. |
| `verifiedAt` | Date the pinned version was last confirmed upstream. |
| `notes` | Free text, including known upstream quirks. |

## How `pi` consumes a package

Pi reads package declarations from `~/.pi/agent/settings.json` (personal) or
`.pi/settings.json` (project, after trust). A declaration is a source string:
`npm:<name>@<version>`, `git:<host>/<owner>/<repo>@<ref>`, or a local path. Pi
installs npm packages under its own npm directory, clones git packages and
reconciles them to the declared ref, then loads the resources named under the
`pi` key of the package's `package.json` — or, without that key, the conventional
`extensions/`, `skills/`, `prompts/`, and `themes/` directories.

That makes the bucket a pair of verbs over an existing surface, not a second
installer: `install` calls `pi install <spec>`, `remove` calls
`pi remove <source>`, and `list` reports the manifest alongside whether the same
package is currently declared. An exact npm version is never re-checked at
startup, and a git commit ref is only fetched when it is not already checked out,
so a pinned manifest stays pinned.

## Commands

```sh
node src/bucket.ts list                 # pinned version, source type, and whether pi already declares it
node src/bucket.ts info pi-egm          # manifest details, install spec, managed directory
node src/bucket.ts install pi-egm       # pi install npm:@tklu/pi-egm@0.6.2
node src/bucket.ts update               # resolve upstream, rewrite the manifests that moved
node src/bucket.ts update --dry-run     # resolve and report, write nothing
node src/bucket.ts remove pi-egm        # pi remove npm:@tklu/pi-egm
node src/bucket.ts check                # exit 1 when an upstream moved (verify:bucket)
node src/validate-bucket.ts             # schema and id checks, runs in npm run validate
```

`install`, `remove`, and `update` accept `--dry-run` and print the exact `pi`
command instead of running it. `install` and `remove` also accept `--local`, which
keeps the declaration in the project's `.pi/settings.json` instead of the
personal `~/.pi/agent/settings.json`; without a per-project option the bucket
would have to edit the user's global configuration to test a package. A package
that cannot be resolved is reported by name with the cause, and the remaining
packages still resolve, so one unreachable registry does not hide the other
eight.

## Session-start audit

A pin only helps when the package is actually there. `pi` loads a target package
from its own directories under `~/.pi/agent`, and nothing in a package can install
another one while it loads, so the AzSkills Pi package reports the gap instead of
assuming it away: the `azskills` extension compares the pins it ships against the
declaration and the installed tree at `session_start`.

The manifests travel with the package. `node src/package-pi.ts` copies `bucket/` to
`extensions/bucket/`, so an installed copy reads the pins it was built against and
asks nothing of the network or of this repository.

Three inputs, one state per pin:

| Input | Read from |
| --- | --- |
| Pin | `extensions/bucket/<id>.json` — `source` gives the identity, `install.spec` the command |
| Declaration | `~/.pi/agent/settings.json` and the project `.pi/settings.json`, string or `{source}` form |
| Installed | `~/.pi/agent/npm/node_modules/<name>` and `~/.pi/agent/git/<host>/<owner>/<repo>` |

| State | Meaning | What the session says |
| --- | --- | --- |
| `installed` | The package is on disk | Nothing |
| `declared-missing` | Declared, but no package on disk — usually a failed install at startup | Counted in one line pointing at `/azskills-bucket` |
| `undeclared` | Neither declared nor installed | Counted in the same line |

The audit says one line, and only when something is missing:

```text
AzSkills bucket: 9 of 9 pinned third-party Pi packages are not installed. Run /azskills-bucket.
```

A complete install prints nothing and adds nothing to the session. The audit never
installs, never runs `pi`, and never writes a settings file: it counts, and it names
the command that acts. The detail — which pin, why, and one command per package —
lives in `/azskills-bucket`, which is one keystroke away and does not spend a turn.

A packaged bucket that cannot be read in full degrades to one line naming how many
manifests were unreadable rather than failing the session. `src/test-bucket-audit.ts`
covers the four outcomes — installed, declared-missing, undeclared, and a partly
unreadable bucket — and `src/test-pi-extensions.ts` proves the packaged extension
stays silent on a complete install.

## The `/azskills-bucket` panel

`/azskills-bucket` opens a terminal panel over the same pins. It is a TUI component,
not a prompt: it sends no message to the model, writes nothing to the session, and
costs no tokens. In a non-interactive run (`pi -p`, JSON or RPC mode) the command
replies with one line explaining that it needs a terminal and returns.

One screen lists every pin with its description, its category, its source type
(`npm` or `git`), and its state, so an installed row still says where it came from:

```text
> [ ] context-mode  [context] npm · installed  Keeps large tool output out of the conversation...
  [x] pi-serena     [code] npm · missing      Connects Pi to a Serena code-intelligence MCP server...
  [ ] context7-pi (Context7)  [reference] npm · missing  Fetches up-to-date library documentation...
```

A row leads with the `id`, which is the name the manifest, `settings.json` and
`pi remove` all use; the display name follows in parentheses when it differs, as it
does for five of the nine pins. A pin whose package is already on disk is greyed out
and its checkbox refuses: the
panel can only install what is missing.

| Key | Effect |
| --- | --- |
| `Up` / `Down` | Move between pins |
| `Space` | Check or uncheck the pin under the cursor |
| `a` | Check every pin the current filter shows |
| `Ctrl+A` | Check every pin, even with a search typed |
| `Tab` / `Shift+Tab` | Next or previous category tab |
| `1`–`9` | Jump to a tab by position |
| Any character | Filter on `id`, display name, and description as you type |
| `Backspace` | Delete one character of the search |
| `Enter` | Install every checked pin |
| `Esc` | Clear the search first, then close the panel |

`a` is select-all, and it is also a letter a search may start with. The first `a` of
an empty search line checks everything provisionally: if you keep typing, the checks
are put back and the `a` becomes the first letter of the search, so searching for
`az` never checks the bucket. `Ctrl+A` is unconditional.

`Enter` runs `pi install` once per checked pin, in bucket order, with the `install.spec`
that manifest pins — the panel composes no command of its own. Each result stays on
screen: `ok` with the pin's name, or `fail` with the pin's name and the last line the
installer printed. A failure moves on to the next pin, so one unreachable registry
does not withhold the rest. Afterwards the panel re-reads the installed tree, so each
package that landed is now greyed out, and the checks it acted on are cleared.

Rendering measures columns with the helpers Pi ships to extensions — `visibleWidth`
and `truncateToWidth` from `@earendil-works/pi-tui` — rather than counting
characters, and falls back to code points only where the host cannot provide the
package.

`node src/panel-evidence.ts <path to pi's dist/bundle/cli.js>` replays the panel
against a throwaway Pi home with the real `pi install` behind it; its output is
committed in
[`docs/evidence/azskills-bucket-panel.txt`](evidence/azskills-bucket-panel.txt).

What the panel does not do: it never removes a package, never writes
`~/.pi/agent/settings.json` or `trust.json` by hand (`pi install` declares what it
installs), and offers nothing outside the bucket. Removing a pin stays
`pi remove <source>` and `node src/bucket.ts remove <id>`.

## Daily updates

`.github/workflows/update-bucket.yml` runs at 06:00 UTC:

1. validates the committed manifests;
2. runs `node src/bucket.ts update` to resolve every upstream and rewrite the
   manifests that moved;
3. stops when nothing changed, and otherwise commits the manifests to a
   `bucket/updates` branch and opens a pull request;
4. dispatches the validation workflow on that branch, waits for it, and squash
   merges the pull request only after it passes.

Nothing is pushed to `main`. A failing validation run leaves the pull request
open, and a manifest that no longer matches the schema fails the run before
anything is committed. A manual `workflow_dispatch` run with `dry_run` prints the
diff and stops there. Because the same update pull request is reused while it is
open, a change that lands on four consecutive days arrives as one reviewable
branch rather than four.

Two properties of GitHub Actions decide how the pull request is validated:

- A branch pushed with `GITHUB_TOKEN` does not trigger other workflows, so a
  `pull_request` trigger would never fire for the bot's own branch. The job
  dispatches `validate-skills.yml` on the branch instead, because
  `workflow_dispatch` is exempt from that rule. Without this, the merge gate
  would be vacuous: `gh pr checks` reports "no checks" and exits successfully.
- GitHub does create one `pull_request` run for the bot's pull request, but holds
  it as `action_required` until a person approves it, and such a run is not listed
  by `gh pr checks`. The dispatched run is therefore the gate, selected by its
  `workflow_dispatch` event rather than by being the newest run on the branch.
- `GITHUB_TOKEN` may only open a pull request while the repository allows Actions
  to create pull requests. The repository setting is stored in
  `repos/<owner>/<repo>/actions/permissions/workflow` as
  `can_approve_pull_request_reviews`, and it is enabled with:

  ```sh
  gh api -X PUT repos/CYoJkoY/AzSkills/actions/permissions/workflow \
    -f can_approve_pull_request_reviews=true
  ```

  A personal access token stored as the `BUCKET_TOKEN` secret replaces the
  setting: the job prefers it, and its pushes trigger the `pull_request` workflow
  by themselves, so the explicit dispatch is skipped. If neither is in place the
  job fails at the pull request step with a message naming both options, rather
  than reporting a successful run that published nothing.

A release pin only moves when the upstream publishes a stable `x.y.z`. Prerelease
tags such as `0.2.7-dsh.1` are ignored, and a tag that is not a version at all is
skipped instead of being treated as newer.

## Upstream inventory

Versions verified on 2026-12-02 against the npm registry and the GitHub API.

| id | Source | Version | Integrity | Provides | License |
| --- | --- | --- | --- | --- | --- |
| `context-mode` | npm `context-mode` | 2.2.4 | `sha512` from `dist.integrity` | extensions, skills | Elastic-2.0 |
| `context7-pi` | npm `@upstash/context7-pi` | 0.2.0 | `sha512` from `dist.integrity` | extensions, skills, prompts | MIT |
| `rpiv-web-tools` | npm `@juicesharp/rpiv-web-tools` | 2.16.0 | `sha512` from `dist.integrity` | extensions | MIT |
| `modern-web-guidance` | npm `modern-web-guidance` | 1.0.3 | `sha512` from `dist.integrity` | skills | Apache-2.0 |
| `pi-goal-x` | npm `pi-goal-x` | 0.35.5 | `sha512` from `dist.integrity` | extensions | MIT |
| `token-economizer` | git `microsoft/TokenEconomizer` | 0.1.0 (`v0.1.0`) | commit `ec8ff5e` | extensions | Apache-2.0 |
| `stop-that-shit` | git `lennney/stop-that-shit` | 0.2.6 | commit `8d50e94` | extensions, skills | MIT |
| `pi-egm` | npm `@tklu/pi-egm` | 0.6.2 | `sha512` from `dist.integrity` | extensions, skills | Apache-2.0 |
| `pi-serena` | npm `@bacnh85/pi-serena` | 0.10.1 | `sha512` from `dist.integrity` | extensions | MIT |

Two entries need a note.

`pi-egm` is published as `@tklu/pi-egm`. The scope in the original request,
`@tktlu/pi-egm`, is not registered on npm; the installed copy on this machine
declares `@tklu/pi-egm`, so the manifest pins that name.

`pi-serena` is a third-party npm package that wraps the Serena MCP server. It is
unrelated to the built-in `serena` plugin removed in 7.19.0: the plugin carried
its own MCP manifest and hook, while this package is installed by `pi` from npm
like any other bucket entry.

`token-economizer` declares `Apache-2.0` in `package.json` while the repository
license field reports MIT; the manifest records the package-level value.