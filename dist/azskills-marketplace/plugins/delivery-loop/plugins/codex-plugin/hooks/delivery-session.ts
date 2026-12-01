#!/usr/bin/env node
/*
 * Codex SessionStart shell over the host-neutral delivery briefing.
 *
 * A long run outlives one context window. When the session starts or resumes,
 * the goal file on disk is the authoritative record of the objective, its
 * done-when criteria, the progress made, and the next step. Injecting that
 * compass at session start means a compacted or freshly opened context picks up
 * the goal from disk instead of from memory, so the run keeps moving even when
 * Codex's Goal mode is off.
 *
 * The context text itself is assembled in `src/guards/delivery-session.ts`,
 * shared with the Pi extension so the two hosts cannot drift. This file only
 * reads the Codex hook envelope, probes the project on disk, and writes the
 * envelope back.
 *
 * The hook is inert unless a goal file with status `active` resolves from the
 * working directory, and it fails open on any error.
 */

import process from "node:process";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { readGoal } from "../../delivery-loop/scripts/goal.ts";
import { readState, worktreesRoot } from "../../delivery-loop/scripts/state.ts";
import { sessionBriefing } from "../../../src/guards/delivery-session.ts";
import { isRecord } from "./session-state.ts";

function out(value: unknown): void {
  process.stdout.write(JSON.stringify(value) + "\n");
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Finds the nearest ancestor that holds an azflow ledger or goal. A worktree
 * under `.azflow/worktrees/<id>` resolves to the project that owns it, so the
 * briefing fires in a task worktree as well as at the project root.
 */
async function findProject(start: string): Promise<string | null> {
  let current = path.resolve(start);
  for (;;) {
    for (const marker of [path.join(".azflow", "state.json"), path.join(".azflow", "goal.json")]) {
      if (await stat(path.join(current, marker)).then(() => true).catch(() => false)) return current;
    }
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

/** Worktree directory names, used to spot one no ledger task owns. */
async function worktreeNames(project: string): Promise<string[]> {
  const entries = await readdir(worktreesRoot(project), { withFileTypes: true }).catch(() => []);
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

async function main(): Promise<void> {
  const raw = await readStdin();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return;
  }
  if (!isRecord(parsed) || parsed.hook_event_name !== "SessionStart") return;

  const project = await findProject(process.cwd()).catch(() => null);
  if (project === null) return;
  const goal = await readGoal(project).catch(() => null);
  const flow = await readState(project).catch(() => null);
  if (goal === null && flow === null) return;

  const context = sessionBriefing({
    goal,
    flow,
    worktreeDirectories: await worktreeNames(project).catch(() => [] as string[]),
    now: Date.now(),
  });
  if (context === null) return;

  out({ continue: true, hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: context } });
}

main().catch(() => undefined);
