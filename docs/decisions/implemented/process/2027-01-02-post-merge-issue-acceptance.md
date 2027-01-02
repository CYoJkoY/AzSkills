# Agent Note: Separate PR merge from issue acceptance

Status: implemented

## Problem

A passing PR review proves a change is reviewable, not that the original issue
has been resolved on the merged base. Automatic closing references conflate
those states. Private scores hide failed rounds, and destructive loop-reset
instructions can make an interrupted delivery appear to revoke local repair
authority.

## Decision

- Keep issue references non-closing across commits, PR titles and PR bodies.
  A squash merge advances the task to `merged-issue-open`, not `merged`.
- Freeze original acceptance criteria after review. Evaluate them on a clean,
  fetched base containing the confirmed merge commit. Preserve manual criteria
  as manual evidence tied to the tested SHA. Require explicit version and tag
  decisions, without treating verification as permission to publish or tag.
- Confirm publication of every scored review round, before a PR exists on the
  linked issue and afterwards on the PR. Failed publication retains a retryable
  local record and blocks delivery, not independent implementation or tests.
- Persist failed acceptance and one same-issue follow-up before posting the
  report. A failed post can retry without multiplying tasks. Successful
  follow-up acceptance resolves the predecessor chain only after public
  evidence and remote issue closure have been confirmed.
- An interrupted or blocked remote operation does not revoke the authorized
  local task. Keep bounded automatic continuation, but replace destructive
  reset guidance with preservation of checkout, evidence and retry commands.

## Alternatives considered

- Rely on closing keywords and reopen after failure: the issue can disappear
  from active work before any acceptance runs, so this is not the default.
- Add prompt-only reminders: those cannot prevent a merged-but-unfixed task
  from being reported as complete, so executable state and publication gates
  accompany the instructions.
- Treat every remote failure as a total work stop: this unnecessarily blocks
  local repair and worsens recovery after interruption.

## Consequences

Merge and acceptance are separate durable states. Projects must supply their
real outcome checks and cannot use a green PR review as a substitute. Offline
work remains possible, but public evidence must be confirmed before delivery
can finish. Existing reviewed tasks without a plan need source-backed recovery
rather than silently invented or weakened criteria.

## Verification

The acceptance evaluator and CLI integration tests cover original criteria,
manual evidence, release decisions, public evidence, interrupted closure and
same-issue follow-up state. Guard, continuation and message-policy tests cover
non-closing references and retained local editing/testing. Current commands,
input formats and retry behavior are maintained in the
[delivery-loop guide](../../../../skills/modules/delivery-loop.md#accept-the-result-then-close-the-issue).
