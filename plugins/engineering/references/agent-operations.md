# Agent Operations Reference

Load this reference for `engineering` work that runs unattended or manages its
own learning. The canonical `engineering` contract owns scope, gates, and
output. This reference supplies operational detail only.

## Running away from keyboard (AFK)

- Define the stopping condition before starting: a passing check, a merged pull
  request, a file produced, or a real blocker. AFK work without a stop
  condition runs forever or stops at the wrong place.
- Make progress durable: commit or write intermediate state so a crash or
  context loss does not erase the work.
- Prefer reversible steps. Do not deploy, force-push, delete data, or spend
  real money without a human present.
- For every deletion, inspect the exact target and obtain the tool's explicit
  per-call approval. Never rely on an allowlist or unattended cleanup to
  approve deletion; if the guard cannot prove project scope and target safety,
  preserve the data and stop.
- On a real blocker, stop and report it with the exact command, error, and what
  was already tried, instead of looping.

## Keeping a ledger

- Record what was attempted, what worked, what failed, and why, as you go. A
  short ledger beats reconstructing history at the end.
- Tie each claim to evidence: a command output, a test result, a diff hunk.
- When resuming after a break or compaction, read the ledger and current state
  before acting, and recheck anything that may have changed.

## Learning on the job (upskill)

- When a task fails for a reason you did not know, capture the specific lesson
  (the command, the gotcha, the correct pattern), not a vague impression.
- Prefer turning a lesson into a durable artifact: a note, a test, a small
  reference, or a fix to the instructions, so it is reused rather than
  relearned.
- Keep lessons scoped and honest; do not generalize one incident into a broad
  rule without evidence.
- Verify the lesson before recording it: a wrong note is worse than no note.

## Reporting

- Lead with the outcome and the evidence, then the decisions, then what is
  left. An unattended run's report is read after the fact, so it must stand
  alone.
- Name unresolved risks and the exact next action for a human.
