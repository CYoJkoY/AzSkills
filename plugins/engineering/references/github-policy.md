# GitHub CLI and contributor policy

For an issue, pull request, review, comment, or merge, use `gh`. For repository
transport, use `git`. For an endpoint not covered by a high-level command, use
`gh api`. When either CLI or authentication fails, report the blocker.

The engineering dispatcher injects this policy at session, prompt, and subagent
boundaries. Its `PreToolUse` guard rejects GitHub connector tool names, known
direct HTTP commands, and browser/HTTP calls containing GitHub URLs. Normal
`gh`, `gh api`, and remote `git` commands remain available. Existing delivery
gates still apply inside an initialized `azflow` project; its CLI invokes `gh`
and `git` rather than a connector.

## Contributor checks

Publication metadata must not contain automated signatures, generated-by
footers, or automated contributor trailers. Product names in ordinary technical
descriptions remain valid. Keep human credit and required license notices.
The stricter [Delivery Loop publication policy](../../delivery-loop/references/publication.md)
continues to apply to `azflow` metadata.

The guard checks literal commit/issue/PR/comment/review/merge metadata and readable
message/body/JSON input files. It refuses unreadable files, stdin metadata,
dynamic publication text, uninspectable Git identity/history, `--no-verify`,
and attempts to replace `core.hooksPath`. Commit operations check effective Git
author/committer identities; push operations check locally unpushed history.

Git's own `commit-msg` hook checks the final message and identities after Git
has resolved environment variables and message files. The `pre-push` hook checks
the commits being sent, using each actual local/remote ref pair. Deleting a
remote ref does not introduce a commit and is not an attribution violation.
These hooks reject a contaminated operation instead of silently changing credit.

## Enable on a workstation

Trust the engineering hooks after installing or upgrading the plugin. To apply
the tool guard outside projects using that plugin, add a `PreToolUse` entry
with matcher `.*` to the user's `hooks.json`, running:

```powershell
node "E:/AzSkills/plugins/codex-plugin/hooks/github-policy.ts"
```

Use the same handler for `SessionStart`, `UserPromptSubmit`, and `SubagentStart`
for standing guidance. Preserve existing hooks. Review/trust the new handler
when Codex prompts, then start a new session; editing the file alone does not
prove a running client's hook registry has reloaded it.

For Git-level enforcement on this workstation, first inspect existing global
and repository `core.hooksPath` settings. If no hook directory is configured:

```powershell
git config --global core.hooksPath E:/AzSkills/tools/git-hooks
```

The checkout path must remain available, with Git and Node.js on `PATH`. Do not
overwrite another hook installation; integrate these checks into it. A repository
with its own `core.hooksPath` must also integrate the checks there. This setting
changes neither the human contributor identity nor cryptographic commit signing.

## Verify and scope

Run `npm run test:github-policy` and `npm run test:hook-dispatch`. Coverage includes
allowed CLI reads/transport, denied connectors/HTTP, literal/file-backed messages,
dynamic inputs, effective identity, outgoing history, actual hook JSON output,
and human credit. The Git hooks can also be invoked directly with Node.js.

These are deterministic client/Git guards, not an operating-system security
boundary. They cannot inspect opaque custom programs, an already-open browser
tab addressed only by ID, or arbitrary code that bypasses Git/client hooks.
Hook trust and host registration are prerequisites for tool interception.
