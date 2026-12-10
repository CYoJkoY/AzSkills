#!/usr/bin/env node
/*
 * Codex UserPromptSubmit shell over the host-neutral prompt rule.
 *
 * Two jobs, both fail-open. First it records the prompt: the Stop hook cannot
 * always recover the original prompt from the transcript, because a compacted
 * or flooded context may no longer contain it, so a dead-loop restart needs a
 * bounded copy taken the moment the prompt arrives. Second it states the
 * reasoning-leak rule before the first assistant message, which is the only
 * point where a rule can be set without reacting to text already on screen.
 *
 * Which prompts are recorded, and what text is injected, lives in
 * `src/guards/delivery-prompt.ts`. This file only translates the Codex hook
 * envelope (stdin JSON, stdout JSON) into a call on that core and back.
 */

import process from "node:process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promptOutcome, promptRuleContext } from "../../../src/guards/delivery-prompt.ts";
import { MAX_PROMPT_CHARS, withState } from "./session-state.ts";
import { readStdin, type HookResult } from "./hook-result.ts";

interface PromptInput {
  readonly sessionId: string;
  readonly turnId: string;
  readonly prompt: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readInput(raw: unknown): PromptInput | null {
  if (!isRecord(raw)) return null;
  if (raw.hook_event_name !== "UserPromptSubmit") return null;
  const prompt = raw.prompt;
  if (typeof prompt !== "string") return null;
  const session = typeof raw.session_id === "string" ? raw.session_id : "";
  const turn = typeof raw.turn_id === "string" ? raw.turn_id : "";
  return { sessionId: session, turnId: turn, prompt };
}

function emitting(): HookResult {
  return { stdout: {
      continue: true,
      hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: promptRuleContext() },
    } };
}

export async function deliveryPromptStep(raw: string): Promise<HookResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  const input = readInput(parsed);
  if (input === null) return {};
  const outcome = promptOutcome(input, MAX_PROMPT_CHARS);
  if (outcome.kind === "silent") return {};
  if (outcome.kind === "capture") {
    await withState(input.sessionId, (state) => ({
      next: {
        ...state,
        prompt: {
          text: outcome.text,
          turnId: outcome.turnId,
          capturedAt: Date.now(),
        },
      },
      result: undefined,
    }));
  }
  return emitting();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await deliveryPromptStep(await readStdin());
  if (result.stdout !== undefined) process.stdout.write(JSON.stringify(result.stdout) + "\n");
}
