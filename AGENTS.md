# Repository instructions

## GitHub transport and contributor identity

All GitHub remote work MUST use `gh` CLI (`gh api` included) and `git` commands.
Do not use GitHub MCP/connectors, browser automation, direct HTTP clients, or
custom API scripts as alternatives. If authentication or a CLI fails, report
the blocker; do not switch transports.

Never add Codex/AI signatures, generated-by footers, automated co-author
trailers, or automated Git author/committer identities to commits, issues,
pull requests, comments, reviews, or merge messages. Keep existing human
credit and required third-party license notices.

Always merge pull requests with squash (`gh pr merge --squash`). Do not use
merge commits or rebase merges: they clutter the base history with intermediate
commits and make each change harder to review. Treat squash as the only valid
PR merge strategy, including delivery automation and delegated work.

These instructions apply to work in this repository. They set the default route
so ordinary work does not stop to ask for authorization it already has.

## Delivery defaults to issue, branch, pull request, merge

Unless the user, a task brief, or a repository rule explicitly says otherwise,
finish repository work through the full delivery route:

1. Name or open the issue that describes the change, and keep its scope.
2. Branch from the default branch, using the `issue/` prefix this machine
   configures.
3. Commit coherent steps with messages that explain the change.
4. Open a pull request that states the result, the evidence, and anything left
   unresolved.
5. Merge once the repository checks pass, using the configured squash merge.
6. Keep the issue open after merge. Re-run the original acceptance criteria on
   the fetched merged base, publish the score and evidence in a PR/issue comment,
   and close only after acceptance passes. Use `Refs #N`, never automatic closing
   keywords; failed acceptance continues through further PRs on the same issue.

Record version/tag decisions proactively, including reasons when neither is
needed. Every review round publishes its score, findings and verification.
A remote blocker or interrupted goal pauses that step, not local editing or
testing; preserve completed work and the exact recovery command.

Questions the user did not ask, a local edit, a review, or an explicitly
read-only task stay inside the stage they asked for. Still ask before
publishing packages, deploying, rewriting published history, force-pushing a
shared branch, or deleting remote branches or data.

## Terminal work stays in PowerShell 7

Run every shell command in PowerShell 7 (`pwsh`). Do not drop into `cmd`,
`cmd /c`, `bash`, `sh`, `wsl`, Git Bash, or Windows PowerShell 5.1 mid-task,
because the next command then fails on quoting, paths, or error semantics.
Rewrite an assumed cmd or POSIX command in PowerShell instead: `Get-ChildItem`
for `dir` or `ls`, `Remove-Item` for `del` or `rm`, `Select-String` for
`grep`, `Get-Content` for `cat`, and `$env:NAME` for `%NAME%`. When a nested
shell is unavoidable, spawn `pwsh -NoLogo -NoProfile -Command "..."`.
