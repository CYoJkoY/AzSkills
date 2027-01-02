# EGM review

The loop does not review its own work. A model that implements a change and then
scores it grades its own reasoning, which over-scores the change and hides the
defects it introduced. The loop therefore hands every review to the Elephant-
Goldfish Model (EGM), a review engine built to find what the author missed, and
keeps the scoring mechanical so neither side can type its own number.

The loop bundles localized EGM persona instructions with upstream attribution
and license. It selects three complementary roles from changed-file categories,
asks each to inspect the cumulative task diff in a fresh context, and requires
complete per-role attestations before scoring. It needs no host-specific plugin
cache and does not spawn unrelated EGM orchestration personas.

## Why a window

The delivery guard blocks sub-agent spawns because a task must stay one agent:
each handoff loses context and mid-task overhead grows. Review is the one
exception, because review is the one step that must not share the author's
context. Instead of a permanent escape hatch, the loop opens a short-lived
window:

```text
azflow review-open <task> [--reviewer <id>] [--ttl 20] [--max-agents 3] [--json]
```

- The command requires a claimed worktree and records the task, the current head
  SHA, the reviewer id (default `egm-goldfish`), a TTL in minutes (1-120, default
  20), a spawn budget (1-8, default 3), and a file-sensitive list of required
  reviewer ids, personas, instruction files, and review focus. The budget must
  fit all selected roles.
- It writes `.azflow/review-window.json` atomically next to the ledger.
- While the file exists, targets this task and head, and has not expired, the
  guard permits a sub-agent spawn. Every other spawn stays denied.
- `azflow review` deletes the window after it scores, so a later round must open
  its own window at its own head. A stale window cannot authorise new work.

The window is a permission, not an attestation. A round still fails unless a
fresh-context reviewer attests that it ran (see below), so opening a window and
skipping the review gains nothing.

`azflow doctor` reports the bundled EGM role set; it does not depend on an
installation-specific plugin cache.

## Reviewer protocol

1. Run the project's own checks on the final head, then `azflow review-open`.
2. Spawn every role listed in the window in a fresh context. Every reviewer must start with no
   inherited conversation: `fork_context: false`, or `fork_turns: "none"`.
3. Each reviewer reads the diff, the changed files, and the repository state it
   needs; it never reads the author's reasoning or a prior round's verdict.
4. Follow each listed instruction file and focus. The plan selects
   implementation, documentation, or design reviewers from the changed paths.
5. Merge the reviewers' findings into one record. Keep every finding; do not
   drop one because another reviewer missed it.
6. Run `azflow review <task> --reviewer <fresh id> --input review.json --scan`
   with `engine: "egm"` and a completed fresh-context attestation for every
   exact role id in the window. Partial coverage injects the blocking P2.
7. Leave the post to the command. `azflow review` publishes every scored round
   as a fixed-template PR comment, or on the linked issue before a PR exists.
   `--no-post` is rejected. A post that fails keeps
   the record and exits 1 with the retry command, and `azflow review-post <task>`
   re-publishes the recorded round. Never write the comment by hand: the guard
   denies `gh pr comment` and `gh pr review` inside a project, and the merge gate
   reads the templated comment back.

If the session has no sub-agent tool, stop and say so. Never simulate a
fresh-context review, never write the attestation yourself, and never fall back
to self-review to make the gate pass. A blocked review is a real state, and the
loop reports it as one.

## Attestation format

```json
{
  "engine": "egm",
  "reviewers": [
    {
      "id": "egm-implementation-readiness",
      "persona": "implementation_readiness",
      "status": "completed",
      "freshContext": true,
      "filesRead": ["src/cart/total.ts", "src/cart/total.test.ts"]
    },
    {
      "id": "egm-codebase-details",
      "persona": "codebase_details",
      "status": "completed",
      "freshContext": true,
      "filesRead": ["src/cart/total.ts"]
    },
    {
      "id": "egm-style",
      "persona": "style",
      "status": "completed",
      "freshContext": true,
      "filesRead": ["src/cart/total.ts"]
    }
  ]
}
```

- `status` is `completed` or `not run`; a reviewer that did not finish is
  recorded honestly instead of omitted.
- `freshContext` must be `true` for a reviewer to count.
- `filesRead` must name the artifacts the reviewer actually read; an empty list
  does not attest a review.
- Every exact role id and persona listed by `review-open` must be `completed`
  in a fresh context. `filesRead` must include that role's exact `instructionFile`
  and at least one repository-relative path in the current diff; otherwise the
  round is unattested and cannot pass.

## How scoring treats it

`azflow review` enforces independence before the scorer runs, so the scorer stays
deterministic:

- `engine: "self"`, or `--engine self`, injects a P2 finding: self-review is not
  a gate. The P2 caps the round at 4.50 and blocks the merge.
- `engine: "egm"` with no open window for this task and head, or with incomplete
  per-role attestations, injects a P2 finding with the reason that failed.
- A clean round records `engine: "egm"` on the review record and the report, so
  the evidence of an independent review travels with the score.

The injected finding is a real P2: it is scored, carried into the next round, and
counted by `ship`. It is not a warning the loop can ignore.

The result reaches the pull request, not just the local file. After scoring, the
report is published as the fixed-template review comment (see
[review-comment.md](review-comment.md)), and `azflow ship` requires that comment
at the recorded round, head, verdict, and score before it merges. A transient post
failure is retried with `azflow review-post <task>`; a hand-written PR comment is
refused by the guard, so the only comment is the attested report.

## Stage coverage

Review depth follows the stage. A docs-only change needs comprehension, style,
and codebase details; a code change needs implementation readiness, codebase
details, and style; a design change needs design critic, structural, and codebase
details. Opening a window with an empty cumulative diff is rejected. Delivery Loop requires
one completely clean round at the final head by default, with additional
consecutive rounds available through `requiredCleanReviews` (1-5). Total rounds
are uncapped. Findings or a changed head reset the streak. Each round uses fresh
reviewer contexts; after convergence, stop reviewing and continue delivery. Each
review covers the cumulative branch diff and cannot inherit an earlier head's clean streak.
