#!/usr/bin/env node
/*
 * Codex PreToolUse shell over the host-neutral PowerShell 7 rule.
 *
 * All the judgement lives in `src/guards/powershell.ts`. This file only
 * translates the Codex hook envelope (stdin JSON, stdout JSON) into a call on
 * that core and back.
 *
 * It fails open: unparseable input, an unknown event, or a non-Windows platform
 * is allowed so the plugin never breaks an unrelated turn.
 *
 * `AZSKILLS_POWERSHELL_GUARD_PLATFORM` pins the platform for the test suite, so
 * the Windows rules are asserted on every CI runner, not only on Windows.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { guardShellCall } from "../../../src/guards/powershell.ts";
import { allow, permission, readStdin, type HookResult } from "./hook-result.ts";

const PLATFORM = process.env.AZSKILLS_POWERSHELL_GUARD_PLATFORM ?? process.platform;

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

export function powershellGuardStep(raw: string): HookResult {
  const event = parseEvent(raw);
  if (event.hook_event_name !== "PreToolUse") {
    return allow();
  }
  const decision = guardShellCall({
    toolName: typeof event.tool_name === "string" ? event.tool_name : "",
    input: (event.tool_input ?? null) as Record<string, unknown> | null,
    platform: PLATFORM,
  });
  return decision.kind === "deny" ? permission("PreToolUse", "deny", decision.reason ?? "") : allow();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = powershellGuardStep(await readStdin());
  if (result.stdout !== undefined) process.stdout.write(JSON.stringify(result.stdout) + "\n");
}
