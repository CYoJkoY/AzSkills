/*
 * Host-neutral UserPromptSubmit discipline for the delivery loop.
 *
 * The hook has two jobs and both are decisions, not side effects. First it
 * decides whether a submitted prompt is worth recording: the Stop hook cannot
 * always recover the original prompt from the transcript, because a compacted
 * or flooded context may no longer contain it, so a dead-loop restart needs a
 * bounded copy taken the moment the prompt arrives. Second it states the
 * reasoning-leak rule before the first assistant message, which is the only
 * point where a rule can be set without reacting to text already on screen.
 *
 * It holds no I/O: no stdin, no stdout, no child process, no filesystem, and no
 * `process` access. The event fields arrive as plain strings and the prompt
 * bound arrives as a number, so the Codex hook shell and the Pi extension share
 * one implementation. The shell keeps the stdin read, the event field
 * extraction, the state file write, and the stdout envelope.
 *
 * The order of the checks below is the rule: an echo of the guard's own block
 * text or of this plugin's injected rule is dropped silently, a missing session
 * id still emits the rule, and only a non-empty prompt is recorded.
 */

import { isGuardEcho } from '../../plugins/codex-plugin/hooks/loop-guard.ts';
import { isHygieneEcho, OUTPUT_HYGIENE_RULE } from '../../plugins/codex-plugin/hooks/output-hygiene.ts';

/** The parts of a `UserPromptSubmit` event this rule reads. */
export interface PromptEvent {
  readonly sessionId: string;
  readonly turnId: string;
  readonly prompt: string;
}

/**
 * What the hook should do with one prompt.
 *
 * `silent` writes nothing at all, `rule` writes the standing rule without
 * recording anything, and `capture` records `text` under `turnId` before
 * writing the rule.
 */
export type PromptOutcome =
  | { readonly kind: 'silent' }
  | { readonly kind: 'rule' }
  | { readonly kind: 'capture'; readonly text: string; readonly turnId: string };

/** The context injected on every user prompt: this plugin's standing rule. */
export function promptRuleContext(): string {
  return OUTPUT_HYGIENE_RULE;
}

/**
 * Decide, in the order the hook has always used, what one submitted prompt
 * does. `maxChars` bounds the recorded copy; the caller owns the constant so the
 * state file and the record share one number.
 */
export function promptOutcome(event: PromptEvent, maxChars: number): PromptOutcome {
  // A restart re-sends the guard's own block text as a new prompt. Recording it
  // would replace the real request with a copy of the correction, so skip it.
  if (isGuardEcho(event.prompt)) return { kind: 'silent' };
  // An older installation injected its hygiene rule as context, and a replay can
  // still surface that text as a prompt; recording it would lose the real
  // request, and re-injecting the rule into it would stack copies of itself.
  if (isHygieneEcho(event.prompt)) return { kind: 'silent' };
  if (event.sessionId === '') return { kind: 'rule' };
  if (event.prompt.trim() === '') return { kind: 'silent' };
  return { kind: 'capture', text: event.prompt.slice(0, maxChars), turnId: event.turnId };
}
