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
 * `src/guards/delivery-prompt.ts`, shared with the Pi extension so the two hosts
 * cannot drift. This file only translates the Codex hook envelope (stdin JSON,
 * stdout JSON) into a call on that core and back.
 */

import process from "node:process";
import { promptOutcome, promptRuleContext } from "../../../src/guards/delivery-prompt.ts";
import { MAX_PROMPT_CHARS, withState } from "./session-state.ts";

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

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

function emitting(): void {
  process.stdout.write(
    JSON.stringify({
      continue: true,
      hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: promptRuleContext() },
    }) + "\n",
  );
}

async function main(): Promise<void> {
  const raw = await readStdin();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return;
  }
  const input = readInput(parsed);
  if (input === null) return;
  const outcome = promptOutcome(input, MAX_PROMPT_CHARS);
  if (outcome.kind === "silent") return;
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
  emitting();
}

main().catch(() => undefined);
