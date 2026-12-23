#!/usr/bin/env node
/*
 * Stop protocol shell over the host-neutral delivery-loop Stop decisions.
 *
 * All the judgement lives in `src/guards/delivery-stop.ts`, shared with every
 * host that runs the loop, so the restart and continuation rules have one
 * implementation. This file only supplies what it can observe -- the stdin
 * event, the transcript snapshot, the goal file, and the delivery ledger -- and
 * writes the block decision back as Codex JSON.
 *
 * Nothing here opens a new conversation. The block decision hands the prompt
 * back to the same session so the model can continue with a different approach.
 * The guard fails open and never emits more than its per-turn budgets allow.
 *
 * The two decisions are separate calls because the goal run's read-modify-write
 * records progress: it may only run once the restart decision has declined to
 * void the turn.
 */

import process from "node:process";
import { stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stopContinuationDecision, stopRestartDecision } from "../../../src/guards/delivery-stop.ts";
import { isRecord, pruneState, withState } from "./session-state.ts";
import { readTurnSnapshot } from "./transcript.ts";
import { advanceGoal, findGoalProject, readGoal } from "../../delivery-loop/scripts/goal.ts";
import { readState } from "../../delivery-loop/scripts/state.ts";
import { readStdin, type HookResult } from "./hook-result.ts";

interface StopInput {
  readonly sessionId: string;
  readonly turnId: string;
  readonly stopHookActive: boolean;
  readonly message: string | null;
  readonly transcriptPath: string | null;
}

const env = (name: string): boolean => process.env[name] === "1" || process.env[name] === "true";

function readInput(raw: unknown): StopInput | null {
  if (!isRecord(raw)) return null;
  if (raw.hook_event_name !== "Stop") return null;
  const message = raw.last_assistant_message;
  if (message !== null && typeof message !== "string") return null;
  return {
    sessionId: typeof raw.session_id === "string" ? raw.session_id : "",
    turnId: typeof raw.turn_id === "string" ? raw.turn_id : "",
    stopHookActive: raw.stop_hook_active === true,
    message: typeof message === "string" ? message : null,
    transcriptPath: typeof raw.transcript_path === "string" ? raw.transcript_path : null,
  };
}

/**
 * Finds the azflow project that owns `start`: a directory carrying either the
 * delivery ledger or a goal file, or the worktree below one.
 *
 * Ordinary work legitimately reads the same pair of files three times, so the
 * restart is scoped to the projects this plugin is accountable for. Leaked
 * reasoning is left to the model; a blank final reply is recorded everywhere but
 * only counts as a dead loop inside that same scope.
 */
async function findScopeProject(start: string): Promise<string | null> {
  let current = path.resolve(start);
  for (;;) {
    for (const name of ["state.json", "goal.json"]) {
      const found = await stat(path.join(current, ".azflow", name))
        .then(() => true)
        .catch(() => false);
      if (found) return current;
    }
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

export async function deliveryStopStep(raw: string): Promise<HookResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  const input = readInput(parsed);
  if (input === null || input.sessionId === "") return {};
  if (env("AZFLOW_ALLOW_STOP")) return {};
  const project = await findGoalProject(process.cwd()).catch(() => null);
  const goal = project === null ? null : await readGoal(project).catch(() => null);
  if (goal !== null && goal.status !== "active" && goal.status !== "complete") return {};

  const snapshot = await readTurnSnapshot(input.transcriptPath, input.turnId).catch(() => null);
  const now = Date.now();
  const scope = await findScopeProject(process.cwd()).catch(() => null);
  const restartScope = scope !== null;

  const outcome = await withState(input.sessionId, (stored) => {
    const decision = stopRestartDecision({
      state: pruneState(stored, now),
      turnId: input.turnId,
      message: input.message,
      snapshotPrompt: snapshot?.prompt ?? null,
      toolCalls: snapshot?.toolCalls ?? [],
      restartScope,
      stopHookActive: input.stopHookActive,
      now,
    });
    return { next: decision.nextState, result: decision.reason };
  });

  if (outcome !== null && outcome.stored && outcome.result !== null) {
    return { stdout: { decision: "block", reason: outcome.result } };
  }

  // A goal run is what gives the loop Goal-mode stamina without Goal mode: the
  // objective, done-when criteria, next step, and budget live on disk, so the
  // turn keeps going and a compacted context is re-grounded from the goal file.
  // The turn's final message is the only reliable description of why it
  // stopped, so a transient failure can be retried instead of counted as a
  // stall.
  let goalReason: string | null = null;
  if (project !== null) {
    const advance = await advanceGoal(project, Date.now(), { reply: input.message }).catch(() => null);
    goalReason = advance === null ? null : advance.reason;
  }

  const reason = stopContinuationDecision({
    stopHookActive: input.stopHookActive,
    allowStop: env("AZFLOW_ALLOW_STOP"),
    restartScope,
    goalReason,
    goalPresent: project !== null,
    flow: scope === null ? null : await readState(scope).catch(() => null),
  });
  if (reason !== null) return { stdout: { decision: "block", reason } };
  return {};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await deliveryStopStep(await readStdin());
  if (result.stdout !== undefined) process.stdout.write(JSON.stringify(result.stdout) + "\n");
}
