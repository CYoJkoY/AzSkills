/*
 * Host-neutral delivery-loop PreToolUse decisions.
 *
 * A delivery run is one long unattended turn that commits, pushes a task
 * branch, opens a pull request, and merges it. The rules that keep that honest
 * are the same on every host: refuse a sub-agent spawn outside a review window,
 * refuse the commands that bypass the ledger gates, refuse a blank commit and a
 * whole-volume delete, and only then drop the approval prompts a long run would
 * otherwise drown in.
 *
 * The order matters as much as the rules. A denial is always decided before an
 * approval, so the command allowlist can never lift a guard decision; the
 * dead-loop breaker interrupts a call before the approval path waves it through;
 * and a delete is approved only after the whole-volume check has run. This
 * module owns that order, so a host cannot reorder it by accident.
 *
 * It holds no I/O of its own: no stdin, no stdout, no child process, no
 * filesystem, and no `process` access. Every fact the decision reads -- the
 * project scope, its base branch, the current branch and head, the review
 * window, the goal command allowlist, and the six escape-hatch flags -- arrives
 * in the context object. The Codex hook shell performs the filesystem and git
 * probes and the per-session state read/write, and passes the pruned state to
 * `loopBreakerDecision`. The rule libraries under `plugins/codex-plugin/hooks`
 * are imported, not copied, so the two hosts cannot drift.
 */

import {
  bashCommand,
  blankCommitReason,
  catastrophicDeleteReason,
  denyReasonForBash,
  denyReasonForTool,
  isBoundedPush,
  isDeleteCommand,
  isShellTool,
  shellSegments,
  shellTokens,
} from '../../plugins/codex-plugin/hooks/guard.ts';
import type { BashContext, ReviewWindowCheck } from '../../plugins/codex-plugin/hooks/guard.ts';
import { isAllowedCommand, isSafeBuiltinCommand } from '../../plugins/codex-plugin/hooks/goal-allowlist.ts';
import { loopBreakerReason } from '../../plugins/codex-plugin/hooks/loop-guard.ts';
import { fingerprint } from '../../plugins/codex-plugin/hooks/session-state.ts';
import type { DeliveryState, PromptRecord } from '../../plugins/codex-plugin/hooks/session-state.ts';

/** The escape hatches a host reads from its environment and passes in as flags. */
export interface DeliveryGuardFlags {
  readonly allowSubagents: boolean;
  readonly allowManualMerge: boolean;
  readonly allowBaseWrites: boolean;
  readonly allowGhCreate: boolean;
  readonly allowManualPrComment: boolean;
  readonly noAutoApprove: boolean;
}

/**
 * Everything the decision reads, already resolved by the host.
 *
 * `project` and `cwd` name the scope the host probed; the rules below read only
 * the facts derived from them (`base`, `goalCommands`, `branch`, `branchFor`),
 * so this module never resolves a path or runs a command itself.
 */
export interface DeliveryGuardContext {
  readonly toolName: string;
  readonly toolInput: unknown;
  /** The azflow project the host found by walking up to `.azflow/state.json`. */
  readonly project: string;
  /** Protected base branch from `.azflow/state.json`. */
  readonly base: string;
  /** Working directory of the call, as the host reports it. */
  readonly cwd: string;
  /** Branch of `cwd`, or null when it cannot be determined. */
  readonly branch: string | null;
  /** Current commit of `cwd`, or null outside a repo / on failure. */
  readonly head: string | null;
  /** The open review window, or null when there is none. */
  readonly reviewWindow: ReviewWindowCheck | null;
  /** `.azflow/goal.json` command patterns; empty when there is no goal. */
  readonly goalCommands: readonly string[];
  /**
   * Resolves the branch each `git -C <dir>` / `cd <dir> && git` target is on.
   * The host supplies it because only the host can run git; omitting it judges
   * a redirected call by the caller's own branch.
   */
  readonly branchFor?: (dir: string | null) => string | null;
  readonly flags: DeliveryGuardFlags;
  /** Host clock, so a review window is judged against one instant. */
  readonly now: number;
}

/**
 * `approve` is a request to skip the approval prompt, not a verdict: a host
 * still applies its own dead-loop breaker before honouring it, which is why the
 * deny rules are decided before this kind is ever returned.
 */
export interface DeliveryGuardDecision {
  readonly kind: 'allow' | 'deny' | 'approve';
  /** Present when `kind` is `deny` or `approve`; safe to show to the model. */
  readonly reason?: string;
}

/**
 * True when a segment invokes `git push`, including `git -C <dir> push`.
 */
function isPushInvocation(tokens: readonly string[]): boolean {
  if (tokens[0] !== 'git') return false;
  let index = 1;
  while (index < tokens.length) {
    const token = tokens[index] ?? '';
    if (token === '-C') {
      index += 2;
      continue;
    }
    if (token.startsWith('-')) {
      index += 1;
      continue;
    }
    return token === 'push';
  }
  return false;
}

/**
 * True when every simple shell segment is a built-in safe command, one of the
 * goal's own allowed patterns, a delete, or the loop's bounded task-branch
 * push. A compound command is approved only when all of its parts are, so
 * `rg x > out && rm -rf /` cannot ride in on its first half. `cd`/`pushd` are
 * navigation and are approved with at most one argument.
 */
function commandAutoApproved(command: string, patterns: readonly string[], context: BashContext): boolean {
  const segments = shellSegments(command).map((segment) => segment.trim()).filter((segment) => segment !== '');
  if (segments.length === 0) return false;
  const push = isBoundedPush(command, context);
  return segments.every((segment) => {
    const tokens = shellTokens(segment);
    const head = tokens[0] ?? '';
    if (head === 'cd' || head === 'pushd' || head === 'Set-Location') return tokens.length <= 2;
    // Deleting is ordinary loop work -- a stale worktree, a scratch build
    // directory, a merged branch -- so it is approved without a prompt. The
    // one delete the loop refuses is a whole-volume target, and that check
    // runs as a deny rule before this function is reached.
    if (isDeleteCommand(segment)) return true;
    if (isPushInvocation(tokens)) return push;
    return isSafeBuiltinCommand(tokens) || isAllowedCommand(tokens, patterns);
  });
}

/**
 * Decide one PreToolUse call inside an azflow project.
 *
 * The checks run in the order the loop depends on: the sub-agent rule, then the
 * command deny rules, then a blank commit, then a catastrophic delete, and only
 * then the auto-approval. The host runs its dead-loop breaker between this call
 * and acting on an `approve`, so a repeated call is still interrupted.
 */
export function guardDeliveryCall(context: DeliveryGuardContext): DeliveryGuardDecision {
  const flags = context.flags;

  if (!flags.allowSubagents) {
    const reason = denyReasonForTool(context.toolName, context.reviewWindow, context.now, context.head);
    if (reason !== null) return { kind: 'deny', reason };
  }

  if (!isShellTool(context.toolName)) return { kind: 'allow' };

  const command = bashCommand(context.toolInput);
  const bash: BashContext = { branch: context.branch, base: context.base, branchFor: context.branchFor };
  const reason = denyReasonForBash(command, bash, {
    allowManualMerge: flags.allowManualMerge,
    allowBaseWrites: flags.allowBaseWrites,
    allowGhCreate: flags.allowGhCreate,
    allowManualPrComment: flags.allowManualPrComment,
  });
  if (reason !== null) return { kind: 'deny', reason };

  // A blank commit records nothing to review and nothing to resume from, and
  // a whole-volume delete destroys work no task owns. Both are refused before
  // the approval path, which would otherwise wave them through.
  const blank = blankCommitReason(command);
  if (blank !== null) return { kind: 'deny', reason: blank };
  const catastrophic = catastrophicDeleteReason(command);
  if (catastrophic !== null) return { kind: 'deny', reason: catastrophic };

  // Approval comes after the deny rules and the dead-loop breaker: the
  // allowlist removes prompts, it never lifts a guard decision.
  if (!flags.noAutoApprove && commandAutoApproved(command, context.goalCommands, bash)) {
    return { kind: 'approve', reason: 'AZFLOW delivery loop: bounded command auto-approved.' };
  }

  return { kind: 'allow' };
}

/** Identical consecutive shell calls that trip the in-turn loop breaker. */
const MAX_IDENTICAL_CALLS = 4;
/**
 * Breaker interruptions allowed per turn. With a known turn id the Stop hook
 * counts the same restarts, so this bounds only the breaker's share of that
 * budget; with no turn id the Stop hook counts none and this caps the breaker
 * alone.
 */
const MAX_BREAKERS_PER_TURN = 2;

export interface LoopBreakerInput {
  /** Session state after the host pruned aged-out counters. */
  readonly state: DeliveryState;
  readonly turnId: string;
  /** `normalizeCall` identity of the call about to run. */
  readonly signature: string;
  /** Host clock, recorded on the restart the breaker spends. */
  readonly now: number;
  /**
   * The prompt record the host read from the state, if any. It travels beside
   * the state because only this turn's prompt may be quoted back.
   */
  readonly prompt: PromptRecord | null;
}

export interface LoopBreakerDecision {
  /**
   * State to store. Null only when the call has no identity, which must leave
   * the stored state untouched rather than rewrite it unchanged.
   */
  readonly nextState: DeliveryState | null;
  /** Denial text when the breaker fires, otherwise null. */
  readonly reason: string | null;
}

/**
 * Counts consecutive identical calls and returns a breaker reason once the same
 * call repeats. The counter resets on every interruption so a later, deliberate
 * re-run of the same command is not denied forever. The host supplies the
 * pruned state and stores the next one, so the counter survives the call
 * without this module touching a file.
 */
export function loopBreakerDecision(input: LoopBreakerInput): LoopBreakerDecision {
  if (input.signature === '') return { nextState: null, reason: null };

  const state = input.state;
  const print = fingerprint(input.signature);
  const previous = state.toolRun;
  const sameRun =
    previous !== null && previous.fingerprint === print && (input.turnId === '' || previous.turnId === input.turnId);
  const count = sameRun ? previous.count + 1 : 1;
  if (count < MAX_IDENTICAL_CALLS) {
    return {
      nextState: { ...state, toolRun: { fingerprint: print, count, turnId: input.turnId } },
      reason: null,
    };
  }

  const used = state.restarts.filter((restart) => restart.turnId === input.turnId).length;
  const recordRestart = used < MAX_BREAKERS_PER_TURN;
  const nextState: DeliveryState = {
    ...state,
    toolRun: { fingerprint: print, count: 0, turnId: input.turnId },
    restarts: recordRestart ? [...state.restarts, { turnId: input.turnId, at: input.now }] : state.restarts,
  };
  if (!recordRestart) return { nextState, reason: null };

  // Quote the prompt only when it belongs to this turn; another turn's prompt
  // would mislead the model, and the pre-tool hook has no transcript to fall
  // back on.
  const prompt =
    input.prompt !== null && (input.turnId === '' || input.prompt.turnId === input.turnId) ? input.prompt.text : null;
  return {
    nextState,
    reason: loopBreakerReason({ period: 1, repeats: count, signature: input.signature, total: count }, 'tool', prompt),
  };
}
