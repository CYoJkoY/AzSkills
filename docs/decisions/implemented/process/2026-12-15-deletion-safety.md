# Agent Note: Fail closed on destructive cleanup

Status: implemented

## Problem

Delivery-loop deletion was auto-approved as routine work. Its guard only
blocked whole-volume targets and did not tie a deletion to the discovered
project. Cleanup also force-removed worktrees after checking only Git's tracked
working-tree status, which omits ignored files.

## Decision

Treat every deletion as high impact. Never auto-approve filesystem or Git
deletion commands, even when they match a goal allowlist. The delivery guard
checks explicit filesystem targets against the project boundary and rejects
missing, ambiguous, wildcard, variable, system/user, root, and protected Git or
AzFlow state paths. If scope cannot be established, deletion fails closed.
Within-scope deletion proceeds only through the host's per-call approval.

Cleanup uses Git worktree removal without force, allowing Git to preserve
worktrees with untracked or ignored content. Engineering workflow and the loop
reference define ownership checks, exact paths, human approval, and the rule to
preserve data whenever target scope or contents are uncertain.

## Alternatives considered

- Continue auto-approving cleanup after checking only volume roots: this leaves
  project data and system paths exposed to parser gaps and broad targets.
- Check only `git status`: ignored files are omitted, so it does not establish
  that a worktree is disposable.
- Remove all cleanup automation: this avoids deletion but strands routine
  cleanup. Scoped checks plus per-call approval preserve a safe cleanup path.

## Consequences

Automated delivery may pause for human approval on cleanup, and dirty worktrees
may remain until their contents are reviewed. This is intentional: cleanup
cannot trade approval or data preservation for unattended progress. Guard and
hook tests cover unbounded and protected targets, approval behavior, and
scope-resolution failure.
