#!/usr/bin/env node
/*
 * Codex shell over the host-neutral Godot 3.x write guard.
 *
 * The judgement lives in `src/guards/godot3-guard.ts`, shared with the Pi
 * extension so the two hosts cannot drift. This file only reads the Codex hook
 * envelope, resolves the plugin directory Codex substitutes, and writes the
 * payload the guard returns.
 *
 * `PLUGIN_ROOT` is required: the guard runs `scripts/check-godot-3x.ts` and reads
 * `references/api-3.6.json` from the installed plugin directory.
 */

import { runGodotGuard } from "../../../../src/guards/godot3-guard.ts";
import type { HookEvent } from "../../scripts/types.ts";
import { isRecord } from "../../scripts/runtime.ts";

// Codex substitutes PLUGIN_ROOT with the installed plugin directory.
const pluginRoot = process.env.PLUGIN_ROOT;
if (!pluginRoot) throw new Error("PLUGIN_ROOT is required");

async function parseInput(): Promise<HookEvent> {
  let raw = "";
  for await (const chunk of process.stdin) raw += String(chunk);
  if (!raw.trim()) return { hook_event_name: "" };
  // Malformed input must never block unrelated edits; only parsed Godot
  // content is allowed to deny a write.
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return { hook_event_name: "" };
    const name = parsed.hook_event_name;
    return { ...parsed, hook_event_name: typeof name === "string" ? name : "" };
  } catch {
    return { hook_event_name: "" };
  }
}

const event = await parseInput();
process.stdout.write(JSON.stringify(await runGodotGuard(event, pluginRoot)));