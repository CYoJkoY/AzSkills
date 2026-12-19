# Agent Note: Protect delivery metadata and contributor attribution

Status: implemented

## Problem

The Delivery Loop published caller-supplied issue and pull request content and
trusted effective Git/GitHub identities without checking for AI service details
or automated attribution. A contaminated commit could also reach the GitHub
Contributors view through its author, committer, or a co-author trailer.

## Decision

Make publication hygiene a hard Delivery Loop contract. Reject provider/product/
model and automated identity references, service endpoints/configuration,
credentials, and automated authorship/review attribution before issue, commit,
pull request, review-comment, or merge writes. Verify the effective Git identity
before commit, audit every outgoing commit before push and merge, require a human
GitHub user account for publication, and validate the live pull request author
and metadata before merge. Pin the reviewed PR head at merge and pass the checked
title and body into squash merge metadata.

Reviewer and review-engine details stay in local review records; public reports
retain the evidence and computed score but omit internal reviewer identities.
The Delivery Loop module and its command reference describe the user-facing
contract, while [the publication policy](../../../../plugins/delivery-loop/references/publication.md)
owns its coverage map.

## Alternatives considered

- Rely only on agent instructions: concise, but it cannot stop a supplied body,
  configured Git identity, retry, or tampered live PR from being published.
- Check only the generated issue/PR templates: custom content and later edits
  bypass that check, and commit author/co-author attribution remains unchecked.
- Reject all PR merges: that would prevent automated delivery without protecting
  already-published metadata; checks at every write and before merge address the
  actual disclosure paths.

## Consequences

Publication now fails closed if an identity cannot be verified or any outgoing
commit, public field, or live PR metadata violates the policy. Reports do not
include rejected values. Human attribution remains supported. The check is a
conservative metadata filter; prose that names an AI provider or product also
requires rewriting before publication.

Regression coverage exercises the pure validators and CLI paths for issue,
commit, push retry, PR, review-comment, and merge. Validation: `npm run typecheck`,
`node plugins/delivery-loop/tests/message.test.ts`, and
`node plugins/delivery-loop/tests/cli.test.ts`.

The engineering-wide [GitHub policy](../../../../plugins/engineering/references/github-policy.md)
extends contributor checks to raw CLI calls and final Git commit/push hooks.
GitHub API traffic uses `gh` and repository transport uses `git`, so the same
CLI boundaries can be checked without depending on connector availability.
The general guard permits technical product references; the stricter public
metadata restrictions above continue to apply to Delivery Loop commands.
