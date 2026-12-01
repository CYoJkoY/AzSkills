#!/usr/bin/env node
/*
 * Codex PreToolUse shell over the host-neutral sctl / `scriptcat` MCP rule.
 *
 * All the judgement lives in `src/guards/scriptcat-guard.ts`, shared with the
 * Pi extension so the two hosts cannot drift. This file only translates the
 * Codex hook envelope (stdin JSON, stdout JSON) into a call on that core and
 * back.
 *
 * It fails open: unparseable input, an unknown event, or a tool the core does
 * not govern is allowed so the plugin never breaks an unrelated turn.
 */

import process from "node:process";
import { guardScriptcatCall } from "../../../../src/guards/scriptcat-guard.ts";

function out(value: unknown): void {
  process.stdout.write(JSON.stringify(value));
}

function allow(): void {
  out({ continue: true });
}

function deny(reason: string): void {
  out({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: reason,
    },
  });
}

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

let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  raw += String(chunk);
});
process.stdin.on("end", () => {
  const event = parseEvent(raw);
  if (event.hook_event_name !== "PreToolUse") {
    allow();
    return;
  }
  const decision = guardScriptcatCall({
    toolName: typeof event.tool_name === "string" ? event.tool_name : "",
    input: event.tool_input,
  });
  if (decision.kind === "deny") deny(decision.reason ?? "");
  else allow();
});
