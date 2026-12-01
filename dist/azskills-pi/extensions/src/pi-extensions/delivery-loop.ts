/**
 * Delivery extension: the Pi counterpart of the delivery-loop plugin's Codex hooks.
 *
 * The delivery loop is a ledger and a set of guard rails around a long delivery.
 * Codex wires four hooks for it; Pi's lifecycle covers the same four moments, so
 * this extension answers each one from the same host-neutral cores the hooks call:
 *
 *  - `session_start` → `src/guards/delivery-session.ts`: the compass briefing and
 *    drift checks.
 *  - `before_agent_start` → `src/guards/delivery-prompt.ts`: records the request,
 *    injects the output-hygiene rule.
 *  - `tool_call` → `src/guards/delivery-guard.ts`: the ledger guard, auto-approvals
 *    and the loop breaker on shell calls.
 *  - `agent_before_settle` → `src/guards/delivery-stop.ts`: restarts a dead or
 *    looping turn instead of letting it settle silently.
 *
 * The cores hold no I/O, so this file also does what the Codex shells do: it reads
 * the azflow project from disk, observes the repository with `src/guards/git-refs.ts`
 * (files, not `git`), reads the escape-hatch flags, and stores the per-session loop
 * counters. Nothing here starts a process or speaks the Codex JSON envelope, so a
 * rule can only change in one place and both hosts pick it up.
 *
 * Pi reports the stop decision at `agent_before_settle`, which accepts entries plus
 * `continue: true`; that is the same "hand the prompt back to this session" that
 * Codex expresses with `{decision: "block", reason}`.
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  codexToolInput,
  lastAssistantText,
  PI_TOOL_NAMES,
  usefulContext,
  type PiBeforeAgentStartEvent,
  type PiBoundaryEvent,
  type PiExtensionApi,
  type PiExtensionContext,
  type PiToolCallEvent,
} from './hook-runner.ts';
import { guardDeliveryCall, loopBreakerDecision } from '../guards/delivery-guard.ts';
import { promptOutcome, promptRuleContext } from '../guards/delivery-prompt.ts';
import { sessionBriefing } from '../guards/delivery-session.ts';
import { stopContinuationDecision, stopRestartDecision } from '../guards/delivery-stop.ts';
import { branchForPath, currentBranch, currentHead } from '../guards/git-refs.ts';
import { bashCommand, gitCalls, isShellTool, pushPlans } from '../../plugins/codex-plugin/hooks/guard.ts';
import type { ReviewWindowCheck } from '../../plugins/codex-plugin/hooks/guard.ts';
import { normalizeCall } from '../../plugins/codex-plugin/hooks/loop-guard.ts';
import { MAX_PROMPT_CHARS, pruneState, withState } from '../../plugins/codex-plugin/hooks/session-state.ts';
import { readGoalAllowlist } from '../../plugins/codex-plugin/hooks/goal-allowlist.ts';
import { readGoal } from '../../plugins/delivery-loop/scripts/goal.ts';
import { readState, worktreesRoot } from '../../plugins/delivery-loop/scripts/state.ts';

/** Matches `MAX_RESTARTS_PER_TURN` in `delivery-stop.ts`. */
const MAX_RESTARTS_PER_TURN = 2;

/**
 * Markers that make a directory the owner of the turn. The guard needs the ledger
 * because it reads the base branch from it; the briefing and the stop rules also
 * act on a goal-only project, which is what `azflow goal start` leaves behind.
 */
const LEDGER_MARKER: readonly string[] = ['state.json'];
const PROJECT_MARKERS: readonly string[] = ['state.json', 'goal.json'];
/** The text Pi may show for a block, or null when the rule said nothing usable. */
function blockText(reason: string | null): string | null {
  const text = (reason ?? '').trim();
  return text === '' ? null : text;
}

const env = (name: string): boolean => process.env[name] === '1' || process.env[name] === 'true';

/** True when `dir` holds one of the `.azflow` markers. */
async function hasMarker(dir: string, markers: readonly string[]): Promise<boolean> {
  for (const name of markers) {
    const found = await stat(path.join(dir, '.azflow', name))
      .then(() => true)
      .catch(() => false);
    if (found) return true;
  }
  return false;
}

/**
 * Finds the azflow project that owns `start`: the nearest ancestor carrying one of
 * the markers. The delivery loop works inside `.azflow/worktrees/<id>`, one
 * directory below the project, so scope that only looked at the working directory
 * would stop protecting the very turns it exists for.
 */
async function findProject(start: string, markers: readonly string[]): Promise<string | null> {
  let current = path.resolve(start);
  for (;;) {
    if (await hasMarker(current, markers)) return current;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

/** `.azflow/state.json`'s `config.base`, or null when the ledger states none. */
async function readBase(project: string): Promise<string | null> {
  const text = await readFile(path.join(project, '.azflow', 'state.json'), 'utf8').catch(() => null);
  if (text === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const config = (parsed as { config?: unknown }).config;
  if (typeof config !== 'object' || config === null) return null;
  const base = (config as { base?: unknown }).base;
  return typeof base === 'string' && base !== '' ? base : null;
}

/**
 * Reads the short-lived review window, if one is open. An open window is the only
 * way a sub-agent call is allowed inside a delivery loop, and it is checked again
 * by the guard; a malformed or missing file simply means no window.
 */
async function readReviewWindow(project: string): Promise<ReviewWindowCheck | null> {
  const text = await readFile(path.join(project, '.azflow', 'review-window.json'), 'utf8').catch(() => null);
  if (text === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const record = parsed as Record<string, unknown>;
  if (typeof record.engine !== 'string' || typeof record.expiresAt !== 'string') return null;
  const headSha = typeof record.headSha === 'string' && record.headSha !== '' ? record.headSha : undefined;
  return { engine: record.engine, expiresAt: record.expiresAt, headSha };
}

/**
 * Every directory the command can redirect git into. The guard's branch lookup is
 * called while a decision is being made, so it cannot await; priming it with the
 * `-C <dir>` and `cd <dir> &&` targets means a worktree push is judged by the
 * branch that checkout is on. The guard normalises whitespace before it extracts
 * its own targets, so both spellings are collected.
 */
function redirectedDirectories(command: string): (string | null)[] {
  const normalized = command.replace(/\s+/g, ' ').trim();
  const dirs: (string | null)[] = [];
  for (const text of [command, normalized]) {
    for (const call of gitCalls(text)) dirs.push(call.dir);
    for (const plan of pushPlans(text)) dirs.push(plan.dir);
  }
  return dirs;
}

/** Worktree directory names, used by the briefing to spot one no ledger task owns. */
async function worktreeNames(project: string): Promise<string[]> {
  const entries = await readdir(worktreesRoot(project), { withFileTypes: true }).catch(() => []);
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

export default function deliveryExtension(pi: PiExtensionApi): void {
  /** Pi has no turn id, so each session gets a monotonic counter of its own. */
  const turns = new Map<string, number>();
  const restarts = new Map<string, number>();

  const turnId = (sessionId: string): string => `${sessionId}#${turns.get(sessionId) ?? 0}`;

  /**
   * The briefing fires in a task worktree as well as at the project root, because
   * a resumed context is exactly where the goal file has to be re-read.
   */
  pi.on<{ readonly reason: string }>('session_start', async (_event, context: PiExtensionContext) => {
    const project = await findProject(context.cwd, PROJECT_MARKERS);
    if (project === null) return undefined;
    const goal = await readGoal(project).catch(() => null);
    const flow = await readState(project).catch(() => null);
    // Nothing to resume: an ordinary repository stays untouched.
    if (goal === null && flow === null) return undefined;
    const brief = usefulContext(
      sessionBriefing({
        goal,
        flow,
        worktreeDirectories: await worktreeNames(project),
        now: Date.now(),
      }),
    );
    if (brief === null) return undefined;
    // `nextTurn` keeps the briefing in context without waking an idle session.
    pi.sendMessage({ customType: 'azskills-delivery-briefing', content: brief, display: false }, { deliverAs: 'nextTurn' });
    return undefined;
  });

  pi.on<PiBeforeAgentStartEvent>('before_agent_start', async (event, context: PiExtensionContext) => {
    if (event.messageType !== 'user' || typeof event.prompt !== 'string') return undefined;
    const sessionId = context.sessionManager.getSessionId();
    // A new request starts a new turn: the breaker's identity and the restart
    // budget are both per turn.
    turns.set(sessionId, (turns.get(sessionId) ?? 0) + 1);
    restarts.set(sessionId, 0);
    const outcome = promptOutcome({ sessionId, turnId: turnId(sessionId), prompt: event.prompt }, MAX_PROMPT_CHARS);
    // A replay of the guard's own text is not a request: recording it would
    // replace the real one, and re-injecting the rule would stack copies.
    if (outcome.kind === 'silent') return undefined;
    if (outcome.kind === 'capture') {
      // The Stop and PreToolUse rules quote this back to a compacted context, so
      // the bounds and the record shape are the ones the Codex prompt shell uses.
      await withState(sessionId, (state) => ({
        next: { ...state, prompt: { text: outcome.text, turnId: outcome.turnId, capturedAt: Date.now() } },
        result: undefined,
      }));
    }
    const rule = usefulContext(promptRuleContext());
    if (rule === null) return undefined;
    return { message: { customType: 'azskills-delivery-hygiene', content: rule, display: false } };
  });

  pi.on<PiToolCallEvent>('tool_call', async (event, context: PiExtensionContext) => {
    const sessionId = context.sessionManager.getSessionId();
    const project = await findProject(context.cwd, LEDGER_MARKER);
    // Scope is opt-in per repository: the guard only acts where a ledger states
    // the base branch, so installing the plugin never surprises another repo.
    if (project === null) return undefined;
    const base = await readBase(project);
    if (base === null) return undefined;

    const toolName = PI_TOOL_NAMES[event.toolName] ?? event.toolName;
    const toolInput = codexToolInput(event.toolName, event.input);
    const branch = await currentBranch(context.cwd);
    const decision = guardDeliveryCall({
      toolName,
      toolInput,
      project,
      base,
      cwd: context.cwd,
      branch,
      head: await currentHead(context.cwd),
      reviewWindow: await readReviewWindow(project),
      goalCommands: await readGoalAllowlist(project).catch(() => []),
      branchFor: await branchForPath(project, context.cwd, branch, redirectedDirectories(bashCommand(toolInput))),
      now: Date.now(),
      flags: {
        allowSubagents: env('AZFLOW_ALLOW_SUBAGENTS'),
        allowManualMerge: env('AZFLOW_ALLOW_MANUAL_MERGE'),
        allowBaseWrites: env('AZFLOW_ALLOW_BASE_WRITES'),
        allowGhCreate: env('AZFLOW_ALLOW_GH_CREATE'),
        allowManualPrComment: env('AZFLOW_ALLOW_MANUAL_PR_COMMENT'),
        noAutoApprove: env('AZFLOW_NO_AUTO_APPROVE'),
      },
    });

    // A denial is decided before both the breaker and the approval, so the
    // command allowlist can never lift a guard decision.
    if (decision.kind === 'deny') {
      const reason = blockText(decision.reason ?? '');
      return reason === null ? undefined : { block: true, reason };
    }

    // The breaker interrupts a repeated call before the approval path waves it
    // through. It counts shell calls only: an edit has no identity to compare.
    // `approve` asks the host to skip its approval prompt, and Pi has no approval
    // prompt to skip or pre-approve, so an approved call simply runs.
    if (isShellTool(toolName)) {
      const loop = await breakerReason(sessionId, turnId(sessionId), toolName, bashCommand(toolInput));
      if (loop !== null) return { block: true, reason: loop };
    }

    return undefined;
  });

  /**
   * Reads the loop counters for this turn, asks the core whether the call
   * repeats, and stores the next counters. A failed lock or write never denies:
   * the breaker only interrupts when it could record the interruption.
   */
  async function breakerReason(sessionId: string, turn: string, toolName: string, command: string): Promise<string | null> {
    if (sessionId === '') return null;
    const signature = normalizeCall({ name: toolName, arguments: command });
    const now = Date.now();
    const outcome = await withState(sessionId, (stored) => {
      const state = pruneState(stored, now);
      const breaker = loopBreakerDecision({ state, turnId: turn, signature, now, prompt: state.prompt });
      return { next: breaker.nextState, result: breaker.reason };
    });
    if (outcome === null || !outcome.stored) return null;
    return blockText(outcome.result);
  }

  pi.on<PiBoundaryEvent>('agent_before_settle', async (event, context: PiExtensionContext) => {
    if (event.outcome !== 'completed') return undefined;
    const sessionId = context.sessionManager.getSessionId();
    if (sessionId === '') return undefined;
    const used = restarts.get(sessionId) ?? 0;
    if (used >= MAX_RESTARTS_PER_TURN) return undefined;

    const turn = turnId(sessionId);
    const stopHookActive = event.continue === true;
    // Pi has no transcript path to hand over, so the reply is the only evidence
    // the restart rule gets and the stored prompt is its only replay text.
    const message = lastAssistantText(event.context.messages);
    const now = Date.now();
    const scope = await findProject(context.cwd, PROJECT_MARKERS);
    const restartScope = scope !== null;

    const outcome = await withState(sessionId, (stored) => {
      const restart = stopRestartDecision({
        state: pruneState(stored, now),
        turnId: turn,
        message,
        snapshotPrompt: null,
        toolCalls: [],
        restartScope,
        stopHookActive,
        now,
      });
      return { next: restart.nextState, result: restart.reason };
    });
    const restart = outcome !== null && outcome.stored ? blockText(outcome.result) : null;
    if (restart !== null) {
      restarts.set(sessionId, used + 1);
      return continuation(restart);
    }

    // A goal run is advanced by the host that owns the goal file: `advanceGoal`
    // records progress and probes git, neither of which an in-process extension
    // may do. What is left here is the ledger rule, which is a file read.
    const reason = blockText(
      stopContinuationDecision({
        stopHookActive,
        allowStop: env('AZFLOW_ALLOW_STOP'),
        restartScope,
        goalReason: null,
        flow: scope === null ? null : await readState(scope).catch(() => null),
      }),
    );
    if (reason === null) return undefined;
    restarts.set(sessionId, used + 1);
    return continuation(reason);

    /** Hands the work back to this session instead of letting the turn settle. */
    function continuation(reason: string): unknown {
      return {
        entries: [{ type: 'custom_message', customType: 'azskills-delivery-continuation', content: reason, display: false }],
        continue: true,
      };
    }
  });
}