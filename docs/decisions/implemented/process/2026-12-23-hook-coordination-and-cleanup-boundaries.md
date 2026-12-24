# Agent Note: Hook coordination and temporary cleanup boundaries

Status: implemented

## Problem

Several hook steps run in one dispatcher. A diagnostic step that failed for its
own reason could still contribute an exit code or a deny/block result to the
combined decision, so an unrelated module could reduce the capability of the
whole delivery loop. Temporary cleanup also mixed candidate discovery,
ownership evidence, and deletion authorization, which made root and path
boundaries harder to audit.

## Decision

- Hook results carry an explicit disposition: `safety`, `delivery`, or
  `advisory`. Advisory failures remain visible in stderr and context but cannot
  create a combined denial, stop block, or exit code. Safety and delivery
  decisions remain actionable, with deny/block precedence over approvals.
- PreToolUse runs GitHub, shell, and delivery guards before temporary-file
  bookkeeping or the cleanup gate. The first denial stops later work, so a
  rejected command does not count toward delivery retries or trigger unrelated
  cleanup arbitration.
- Temporary cleanup has three separate stages: discover candidates, prove task
  ownership, and authorize exact deletion. A task root is canonicalized through
  `realpath`, must be a regular directory, and cannot be the filesystem root,
  user home, temporary root, or a system/program directory or its descendants.
- Existing session ownership records may be reused only for the recorded root
  or a descendant of that root. Offline roots use canonical containment rather
  than string prefixes, so sibling paths with similar names are excluded.
- The delivery guard checks the shell's requested working directory and
  verifies deletion target components on disk. A symlink or junction is not
  treated as a path inside the project; ordinary bounded deletions still
  require host approval.
- Registered files and empty directories remain eligible for exact cleanup.
  Stop retains session ownership if its manifest is missing but its artifacts
  remain, so a later stale-session sweep can recover exact-prefix leftovers.
  Unregistered non-empty directories, unknown types, symlink/junction targets,
  active locks, and paths without ownership proof are retained and reported;
  recursive deletion is never authorized for them.

## Alternatives considered

- Let every hook contribute a deny or exit code: this creates hidden priority
  conflicts and lets advisory diagnostics break unrelated commands, so it is
  not used.
- Run cleanup arbitration before safety guards: a command already rejected for
  shell or delivery policy should not enter a second, unrelated decision path.
- Trust raw roots or lower-cased string prefixes: canonical path resolution and
  containment are required to prevent symlink, junction, and sibling-prefix
  boundary errors.
- Recursively delete an unregistered directory: its contents are not proven
  disposable, so the directory and its contents are preserved for inspection.

## Consequences

Advisory route failures no longer make the dispatcher fail a command, while
explicit safety and delivery denials remain fail-closed. Cleanup may retain
more data when ownership or type evidence is incomplete, but it cannot delete
outside the canonical task root or consume an unrelated sibling path. Hook and
manifest tests cover advisory isolation, root ownership, protected roots,
canonical sibling containment, exact orphan cleanup, and non-empty directory
retention.
