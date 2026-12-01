# Output hygiene

A delivery loop runs long turns, so a leaked reasoning tag costs twice: once in
the reply the user reads and once in the context the next turn must carry. A tag
on screen is also a visible defect, so the loop states the expectation before
the turn instead of treating it as a token problem only.

## The rule

No assistant message may carry a raw reasoning block, and a final reply must
also carry visible text. `UserPromptSubmit` (`plugins/codex-plugin/hooks/delivery-prompt.ts`)
injects that rule as `additionalContext` before the turn's first visible text.
It skips its own text when it comes back as a prompt, so a replay cannot replace
the real request. The rule names the tag families as words, never as literal
tags, because a literal tag in an instruction invites a copy-back.

## Scope

The rule shapes the text; it does not detect, block, or rewrite a message.
Streamed text cannot be recalled, so the honest remedy is to state the
expectation before the turn rather than claim a block was removed after the
fact.

## Why not just remove the text

Streamed text cannot be recalled. A hook that says it removed a block is lying to
the user and to the model. The honest remedy is prevention before the message is
written and one clean re-send after it, so the guard never claims a block it
could not take back.

## Interaction with the rest of the loop

- The guard blocks manual merges and base-branch writes; this rule only shapes
  the text. Neither replaces the other.
- Clean output also keeps the review report readable: a shipped reply that opens
  with reasoning text is not a delivery the user can skim.

## Verification

- A new turn receives the standing rule before its first visible text.
- A replayed prompt is not mistaken for the standing rule.
- The rule names tag families as words and carries no literal tag that could be
  copied back.
