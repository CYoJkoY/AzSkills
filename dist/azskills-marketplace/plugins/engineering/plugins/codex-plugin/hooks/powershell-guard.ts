#!/usr/bin/env node
/*
 * Codex PreToolUse shell over the host-neutral PowerShell 7 rule.
 *
 * All the judgement lives in `src/guards/powershell.ts`, shared with the Pi
 * extension so the two hosts cannot drift. This file only translates the Codex
 * hook envelope (stdin JSON, stdout JSON) into a call on that core and back.
 *
 * It fails open: unparseable input, an unknown event, or a non-Windows platform
 * is allowed so the plugin never breaks an unrelated turn.
 *
 * `AZSKILLS_POWERSHELL_GUARD_PLATFORM` pins the platform for the test suite, so
 * the Windows rules are asserted on every CI runner, not only on Windows.
 */

import { guardShellCall } from "../../../src/guards/powershell.ts";

const PLATFORM = process.env.AZSKILLS_POWERSHELL_GUARD_PLATFORM ?? process.platform;

function allow(): void {
  process.stdout.write(JSON.stringify({ continue: true }));
}

function deny(reason: string): void {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: reason,
      },
    }),
  );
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
  const decision = guardShellCall({
    toolName: typeof event.tool_name === "string" ? event.tool_name : "",
    input: (event.tool_input ?? null) as Record<string, unknown> | null,
    platform: PLATFORM,
  });
  if (decision.kind === "deny") deny(decision.reason ?? "");
  else allow();
});