/*
 * Host-neutral delivery-loop Stop decisions.
 *
 * The Stop event is the moment the model believes the turn is finished, which
 * makes it the place to catch a turn that just repeated itself and the place to
 * keep a delivery run alive when the work is not done. Two separate rules live
 * here, because the host can only compute the second one after the first has
 * declined to act:
 *
 *  - `stopRestartDecision` voids a looped attempt: the reply and tool-call
 *    histories are compared, the per-turn restart budget is spent, and the
 *    prompt is quoted back for a fresh attempt. A prompt is only quoted when it
 *    belongs to this turn, and the transcript is a fallback when the state has
 *    none.
 *  - `stopContinuationDecision` decides whether a clean stop is still held open:
 *    first by the goal run's own verdict, then by the delivery ledger's next
 *    step, bounded by `stop_hook_active`, the explicit escape, and the project
 *    scope.
 *
 * It holds no I/O of its own: no stdin, no stdout, no child process, no
 * filesystem, and no `process` access. The host reads the hook event, the
 * transcript snapshot, the goal file and the ledger, and passes what it found
 * as plain values; the per-session state read/write stays in the host. Nothing
 * here opens a new conversation: a block hands work back to the same session.
 */

import { detectReplyLoop, detectToolLoop, loopRestartReason, normalizeReply } from '../../plugins/codex-plugin/hooks/loop-guard.ts';
import type { CallLike } from '../../plugins/codex-plugin/hooks/loop-guard.ts';
import { MAX_SAMPLE_CHARS } from '../../plugins/codex-plugin/hooks/session-state.ts';
import type { DeliveryState } from '../../plugins/codex-plugin/hooks/session-state.ts';
import {
  deliveryContinueReason,
  nextDeliveryAction,
  resumableDeliveryTasks,
} from '../../plugins/delivery-loop/scripts/next-action.ts';
import type { FlowState } from '../../plugins/delivery-loop/scripts/state.ts';

const MAX_RESTARTS_PER_TURN = 2;
const BLANK_REPLY = '';
// Whitespace plus the zero-width marks a model leaves behind when it means to
// send nothing; a reply built only from these is blank.
const INVISIBLE = /[\s\u00AD\u200B-\u200D\u2060\uFEFF]/g;

function isBlankReply(message: string): boolean {
  return message.replace(INVISIBLE, '') === '';
}

/** Records one reply for later repetition checks, keeping the history bounded. */
function appendReply(state: DeliveryState, message: string | null, turnId: string, now: number): DeliveryState {
  if (message === null) return state;
  const isBlank = isBlankReply(message);
  return {
    ...state,
    replies: [
      ...state.replies.slice(-3),
      {
        sample: isBlank ? BLANK_REPLY : normalizeReply(message).slice(0, MAX_SAMPLE_CHARS),
        at: now,
        turnId,
      },
    ],
  };
}

export interface StopRestartInput {
  /** Session state after the host pruned aged-out counters. */
  readonly state: DeliveryState;
  readonly turnId: string;
  /** `last_assistant_message`, or null when the event carries none. */
  readonly message: string | null;
  /** Prompt recovered from the transcript, used when the state has none. */
  readonly snapshotPrompt: string | null;
  /** Tool calls the transcript shows inside the current turn, oldest first. */
  readonly toolCalls: readonly CallLike[];
  /**
   * True when a delivery project owns this turn. A dead-loop restart voids the
   * turn and re-sends the prompt, which is the right repair inside a delivery
   * run and a heavy-handed surprise everywhere else.
   */
  readonly restartScope: boolean;
  readonly stopHookActive: boolean;
  /** Host clock, recorded on the restart the guard spends. */
  readonly now: number;
}

export interface StopRestartDecision {
  /** State to store, with this reply recorded and any restart counted. */
  readonly nextState: DeliveryState;
  /** The `decision: "block"` reason text, or null when the turn may end. */
  readonly reason: string | null;
}

/**
 * Decide whether the turn that just stopped is a dead loop that must be
 * restarted in place, and return the state that records the attempt either way.
 */
export function stopRestartDecision(input: StopRestartInput): StopRestartDecision {
  const state = input.state;

  // A prompt is quoted only when it belongs to this turn. With a known turn
  // id, another turn's prompt would mislead the model; with no id we cannot
  // tell, so the newest stored prompt is the best available text.
  let prompt: string | null = null;
  if (state.prompt !== null && (input.turnId === '' || state.prompt.turnId === input.turnId)) {
    prompt = state.prompt.text;
  }
  if (prompt === null) prompt = input.snapshotPrompt;

  // An empty record turn id must not act as a wildcard: records from another
  // turn, or from an unknown turn, are not this turn's evidence.
  const sameTurn = (id: string): boolean => input.turnId !== '' && id === input.turnId;
  const stateReplies = state.replies.filter((reply) => sameTurn(reply.turnId)).map((reply) => reply.sample);
  if (input.message !== null && !isBlankReply(input.message)) {
    stateReplies.push(input.message);
  }

  const currentBlank = input.message !== null && isBlankReply(input.message);
  const lastSameTurnReply = state.replies.filter((reply) => sameTurn(reply.turnId)).at(-1);
  const blankFinding =
    input.restartScope && currentBlank && lastSameTurnReply?.sample === BLANK_REPLY
      ? { period: 1, repeats: 2, signature: '<blank reply>', total: 2 }
      : null;
  const replyLoop = input.restartScope ? detectReplyLoop(stateReplies) : null;
  const toolLoop = input.restartScope ? detectToolLoop(input.toolCalls) : null;
  const restartsThisTurn = state.restarts.filter((restart) => sameTurn(restart.turnId)).length;
  const canRestart = restartsThisTurn < MAX_RESTARTS_PER_TURN;

  const finding = replyLoop ?? toolLoop ?? blankFinding;
  if (finding === null || !canRestart) {
    return { nextState: appendReply(state, input.message, input.turnId, input.now), reason: null };
  }

  const kind = replyLoop !== null ? 'reply' : toolLoop !== null ? 'tool' : 'blank';
  const nextState = appendReply(
    { ...state, restarts: [...state.restarts, { turnId: input.turnId, at: input.now }] },
    input.message,
    input.turnId,
    input.now,
  );
  // Without a turn id the guard cannot bound its own retries, so it records
  // the attempt but lets the stop-hook-active flag end the loop.
  if (input.turnId === '' && input.stopHookActive) return { nextState, reason: null };
  return { nextState, reason: loopRestartReason(finding, kind, prompt) };
}

export interface StopContinuationInput {
  /** True when the host is already re-entering the turn after a block. */
  readonly stopHookActive: boolean;
  /** The explicit escape (`AZFLOW_ALLOW_STOP`) that keeps a deliberate stop possible. */
  readonly allowStop: boolean;
  /** True when an azflow project owns this turn; outside one the turn simply ends. */
  readonly restartScope: boolean;
  /**
   * The reason the goal run returned, or null when the goal lets the turn end.
   * The goal file's own read-modify-write stays in the host, because advancing a
   * goal records progress and must not run on a turn that was just restarted.
   */
  readonly goalReason: string | null;
  readonly goalPresent?: boolean;
  /** The delivery ledger for this project, or null when it could not be read. */
  readonly flow: FlowState | null;
}

/**
 * Decide whether a clean stop is instead held open, and return the exact
 * `decision: "block"` reason text or null.
 *
 * A goal run is what gives the loop Goal-mode stamina without Goal mode: the
 * objective, done-when criteria, next step, and budget live on disk, so a clean
 * stop that would otherwise end the turn is held only while the goal is active
 * and still making measurable progress. A plain delivery task has no goal file;
 * its gates are correct, but they are only reached when the model remembers to
 * run them, so a turn that opens the pull request and stops leaves the task
 * half-delivered without any error -- this resumes it once from the ledger.
 */
export function stopContinuationDecision(input: StopContinuationInput): string | null {
  if (input.allowStop) return null;
  if (input.goalPresent === true) return input.goalReason;
  // A complete goal still blocks once, so the model reports it; a missing or
  // erroring goal file lets the turn end as usual.
  if (input.goalReason !== null) return input.goalReason;

  // Continue once from the ledger; the stop_hook_active flag ends the retry and
  // an explicit escape keeps a deliberate stop possible.
  if (input.stopHookActive) return null;
  if (!input.restartScope) return null;
  const flow = input.flow;
  if (flow === null || flow.config.autonomy !== 'full') return null;
  const action = nextDeliveryAction(resumableDeliveryTasks(flow.tasks), flow.config.requiredCleanReviews ?? 1);
  if (action === null) return null;
  return deliveryContinueReason(action);
}
