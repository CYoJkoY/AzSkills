/*
 * The value a hook step returns to the dispatcher or to its CLI wrapper.
 *
 * Steps no longer write to stdout themselves, so several of them can run in
 * one process per event. The dispatcher merges the results in registration
 * order; a standalone wrapper prints the single result unchanged.
 */

export interface HookResult {
  readonly stdout?: Record<string, unknown>;
  readonly stderr?: string;
  readonly exitCode?: number;
  readonly [hookDisposition]?: HookDisposition;
}

export type HookDisposition = "safety" | "delivery" | "advisory";

export const hookDisposition = Symbol("hookDisposition");

export function withDisposition(result: HookResult, disposition: HookDisposition): HookResult {
  return {...result, [hookDisposition]: disposition};
}

export async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

export function emit(result: HookResult): void {
  if (result.stdout !== undefined) process.stdout.write(JSON.stringify(result.stdout) + "\n");
  if (result.stderr !== undefined && result.stderr !== "") process.stderr.write(result.stderr.endsWith("\n") ? result.stderr : result.stderr + "\n");
  if (result.exitCode !== undefined) process.exitCode = result.exitCode;
}

export function allow(): HookResult {
  return { stdout: { continue: true } };
}

export function permission(event: "PreToolUse", decision: "allow" | "deny", reason: string, updatedInput?: Record<string, unknown>): HookResult {
  return { stdout: { hookSpecificOutput: {
    hookEventName: event,
    permissionDecision: decision,
    permissionDecisionReason: reason,
    ...(updatedInput === undefined ? {} : {updatedInput}),
  } } };
}

export function context(event: string, text: string): HookResult {
  return { stdout: { continue: true, hookSpecificOutput: { hookEventName: event, additionalContext: text } } };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
