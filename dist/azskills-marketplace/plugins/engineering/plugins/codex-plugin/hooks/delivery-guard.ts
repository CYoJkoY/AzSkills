#!/usr/bin/env node
/*
 * PreToolUse protocol shell over the host-neutral delivery-loop guard.
 *
 * All the judgement lives in `src/guards/delivery-guard.ts`, shared with every
 * host that runs the loop, so the rules have one implementation and cannot
 * drift. This file only supplies what it can observe -- the project scope, the
 * base branch, the current branch and head, the review window, the goal
 * allowlist, the escape-hatch flags, and the per-session loop counters -- and
 * writes the answer back as Codex JSON.
 *
 * The dead-loop counter lives in per-session state, so the host stores it. The
 * breaker still runs between the core's deny rules and its approval, so a
 * repeated call is interrupted before the allowlist waves it through.
 *
 * Scope is opt-in per repository: the guard only acts when `.azflow/state.json`
 * exists in the working directory. Outside an azflow project it always allows,
 * so installing the plugin never surprises an unrelated repository.
 */
import { readFile } from "node:fs/promises";
import { lstatSync, realpathSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { guardDeliveryCall, loopBreakerDecision } from "../../../src/guards/delivery-guard.ts";
import { bashCommand, isShellTool } from "./guard.ts";
import type { ReviewWindowCheck } from "./guard.ts";
import { normalizeCall } from "./loop-guard.ts";
import { pruneState, withState } from "./session-state.ts";
import { readGoalAllowlist } from "./goal-allowlist.ts";
import { allow, isRecord, permission, readStdin, type HookResult } from "./hook-result.ts";

interface StateConfig {
  readonly base: string;
}

/**
 * Auto-approves the call so Codex does not ask the user. Only read-only and
 * bounded commands reach this, because a long run's repeated investigations are
 * the bulk of its approval prompts.
 */
function parseEvent(raw: string): Record<string, unknown> {
  if (!raw.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function currentBranch(cwd: string): string | null {
  const result = spawnSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd, encoding: "utf8", windowsHide: true });
  if (result.status !== 0 || typeof result.stdout !== "string") return null;
  const trimmed = result.stdout.trim();
  return trimmed === "" ? null : trimmed;
}

/** Current commit SHA, or null outside a repo / on failure. */
function currentHead(cwd: string): string | null {
  const result = spawnSync("git", ["rev-parse", "HEAD"], { cwd, encoding: "utf8", windowsHide: true });
  if (result.status !== 0 || typeof result.stdout !== "string") return null;
  const trimmed = result.stdout.trim();
  return trimmed === "" ? null : trimmed;
}

async function readBase(cwd: string): Promise<string | null> {
  try {
    const text = await readFile(path.join(cwd, ".azflow", "state.json"), "utf8");
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) return null;
    const config = (parsed as { config?: unknown }).config;
    if (typeof config !== "object" || config === null) return null;
    const base = (config as StateConfig).base;
    return typeof base === "string" && base !== "" ? base : null;
  } catch {
    return null;
  }
}

/**
 * Finds the azflow project that owns `start`. The delivery loop works inside
 * `.azflow/worktrees/<id>`, one directory below the project, so a guard that
 * only looked at the current directory would stop protecting the very turns it
 * exists for. Walking up to the nearest `.azflow/state.json` keeps the guard on
 * in a worktree and still leaves unrelated repositories untouched.
 */
async function findProjectRoot(start: string): Promise<string | null> {
  let current = path.resolve(start);
  for (;;) {
    const hasState = await readFile(path.join(current, ".azflow", "state.json"), "utf8")
      .then(() => true)
      .catch(() => false);
    if (hasState) return current;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

/**
 * Resolves the branch each `git -C <dir>` / `cd <dir> && git` target is on.
 * Without this the guard judged a worktree push by the session's branch and
 * refused the documented step of pushing a task branch from the project root.
 */
function branchResolver(project: string, cwd: string, branch: string | null): (dir: string | null) => string | null {
  const cache = new Map<string, string | null>();
  return (dir: string | null): string | null => {
    if (dir === null) return branch;
    const base = path.isAbsolute(dir) ? dir : path.resolve(project, dir);
    if (base === path.resolve(cwd)) return branch;
    const cached = cache.get(base);
    if (cached !== undefined) return cached;
    const resolved = currentBranch(base);
    cache.set(base, resolved);
    return resolved;
  };
}

/**
 * Reads the short-lived review window, if one is open. The window is the only
 * way a sub-agent spawn is allowed inside a delivery loop, and it is checked
 * again by the guard; a malformed or missing file simply means no window.
 */
async function readReviewWindow(cwd: string): Promise<{window: ReviewWindowCheck; head: string | null} | null> {
  try {
    const text = await readFile(path.join(cwd, ".azflow", "review-window.json"), "utf8");
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    if (
      typeof record.engine !== "string" ||
      typeof record.expiresAt !== "string" ||
      typeof record.taskId !== "string" ||
      typeof record.headSha !== "string" || record.headSha === ""
    ) {
      return null;
    }
    const state: unknown = JSON.parse(await readFile(path.join(cwd, ".azflow", "state.json"), "utf8"));
    if (state === null || typeof state !== "object" || !("tasks" in state) || !Array.isArray(state.tasks)) return null;
    const task: unknown = state.tasks.find((entry: unknown) => entry !== null && typeof entry === "object" && "id" in entry && entry.id === record.taskId);
    if (task === null || typeof task !== "object" || !("worktree" in task) || typeof task.worktree !== "string" || task.worktree === "") return null;
    const head = currentHead(path.resolve(cwd, task.worktree));
    if (head === null) return null;
    return {window: {engine: record.engine, expiresAt: record.expiresAt, headSha: record.headSha}, head};
  } catch {
    return null;
  }
}

/** Reads `.azflow/goal.json`'s command allowlist, or an empty list when absent. */
async function readGoal(cwd: string): Promise<string[]> {
  return readGoalAllowlist(cwd).catch(() => []);
}

const env = (name: string): boolean => process.env[name] === "1" || process.env[name] === "true";

/**
 * Reads the loop counters for this session, asks the core whether the call
 * repeats, and stores the next counters. A failed lock or write never denies:
 * the breaker only interrupts when it could record the interruption.
 */
async function breakerReason(
  event: Record<string, unknown>,
  toolName: string,
  command: string,
): Promise<string | null> {
  const sessionId = typeof event.session_id === "string" ? event.session_id : "";
  if (sessionId === "") return null;
  const turnId = typeof event.turn_id === "string" ? event.turn_id : "";
  const signature = normalizeCall({ name: toolName, arguments: command });
  const now = Date.now();
  const outcome = await withState(sessionId, (stored) => {
    const state = pruneState(stored, now);
    const decision = loopBreakerDecision({ state, turnId, signature, now, prompt: state.prompt });
    return { next: decision.nextState, result: decision.reason };
  });
  if (outcome === null || !outcome.stored) return null;
  return outcome.result;
}

function verifyDeletionTarget(root: string, target: string): boolean {
  if (target.includes(",")) return false;
  let current: string;
  try {
    current = realpathSync(root);
  } catch {
    return false;
  }
  const relative = path.relative(root, target);
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) return false;
  try {
    for (const component of relative.split(path.sep).filter(Boolean)) {
      current = path.join(current, component);
      if (lstatSync(current).isSymbolicLink()) return false;
    }
    return true;
  } catch (error) {
    return isRecord(error) && error.code === "ENOENT";
  }
}

export async function deliveryGuardStep(raw: string): Promise<HookResult> {
  const event = parseEvent(raw);
  if (event.hook_event_name !== "PreToolUse") {
    return allow();
  }
  const sessionCwd = typeof event.cwd === "string" && path.isAbsolute(event.cwd) ? event.cwd : process.cwd();
  const workdir = isRecord(event.tool_input) ? event.tool_input.workdir : undefined;
  const cwd = typeof workdir === "string" && workdir !== "" ? path.resolve(sessionCwd, workdir) : sessionCwd;
  const project = await findProjectRoot(sessionCwd) ?? (cwd === sessionCwd ? null : await findProjectRoot(cwd));
  if (project === null) {
    return allow();
  }
  const base = await readBase(project);
  if (base === null) {
    return allow();
  }

  const toolName = typeof event.tool_name === "string" ? event.tool_name : "";
  // The branch and its resolver are only consulted by the shell-command rules,
  // so an edit does not pay for the extra `git` probe.
  const shell = isShellTool(toolName);
  const branch = shell ? currentBranch(cwd) : null;
  const review = await readReviewWindow(project);
  const decision = guardDeliveryCall({
    toolName,
    toolInput: event.tool_input,
    project,
    base,
    cwd,
    branch,
    head: review?.head ?? null,
    reviewWindow: review?.window ?? null,
    goalCommands: await readGoal(project),
    branchFor: shell ? branchResolver(project, cwd, branch) : undefined,
    verifyDeletionTarget,
    now: Date.now(),
    flags: {
      allowSubagents: env("AZFLOW_ALLOW_SUBAGENTS"),
      allowManualMerge: env("AZFLOW_ALLOW_MANUAL_MERGE"),
      allowBaseWrites: env("AZFLOW_ALLOW_BASE_WRITES"),
      allowGhCreate: env("AZFLOW_ALLOW_GH_CREATE"),
      allowManualPrComment: env("AZFLOW_ALLOW_MANUAL_PR_COMMENT"),
      noAutoApprove: env("AZFLOW_NO_AUTO_APPROVE"),
    },
  });
  if (decision.kind === "deny") {
    return permission("PreToolUse", "deny", decision.reason ?? "");
  }

  if (shell) {
    const loop = await breakerReason(event, toolName, bashCommand(event.tool_input));
    if (loop !== null) {
      return permission("PreToolUse", "deny", loop);
    }
  }

  if (decision.kind === "approve") {
    return permission("PreToolUse", "allow", decision.reason ?? "");
  }

  return allow();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await deliveryGuardStep(await readStdin());
    if (result.stdout !== undefined) process.stdout.write(JSON.stringify(result.stdout) + "\n");
  } catch (error: unknown) {
  // A guard failure must never block unrelated edits.
    process.stdout.write(JSON.stringify({ continue: true }) + "\n");
    process.stderr.write((error instanceof Error ? error.message : String(error)) + "\n");
  }
}
