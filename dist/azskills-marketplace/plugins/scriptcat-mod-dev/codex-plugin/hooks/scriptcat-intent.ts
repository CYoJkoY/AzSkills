#!/usr/bin/env node
/*
 * Codex UserPromptSubmit shell over the host-neutral ScriptCat-mod-dev intent
 * rule.
 *
 * All the judgement lives in `src/guards/scriptcat-intent.ts`, shared with the
 * Pi extension so the two hosts cannot drift. This file only reads the Codex
 * hook envelope from stdin, resolves the skill paths from `PLUGIN_ROOT`, calls
 * the core, and writes the Codex JSON envelope to stdout.
 *
 * It stays silent on anything unrelated: unparseable input, an unknown event,
 * a non-string prompt, or a prompt the core does not match.
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { scriptcatIntentContext } from "../../../../src/guards/scriptcat-intent.ts";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const readPrompt = (): string | null => {
  let raw = "";
  try {
    raw = fs.readFileSync(0, "utf8");
  } catch {
    return null;
  }
  try {
    const event: unknown = JSON.parse(raw);
    if (!isRecord(event) || event.hook_event_name !== "UserPromptSubmit") return null;
    return typeof event.prompt === "string" ? event.prompt.trim() : null;
  } catch {
    return null;
  }
};

const prompt = readPrompt();
if (prompt === null) process.exit(0);

const pluginRoot = process.env.PLUGIN_ROOT;
const skill = (name: string): string => pluginRoot
  ? path.join(pluginRoot, "skills", name, "SKILL.md")
  : path.join("skills", name, "SKILL.md");

const context = scriptcatIntentContext(prompt, {
  userscript: skill("scriptcat-userscript"),
  sctl: skill("sctl"),
});
if (context === null) process.exit(0);

process.stdout.write(JSON.stringify({
  continue: true,
  hookSpecificOutput: {
    hookEventName: "UserPromptSubmit",
    additionalContext: context,
  },
}) + "\n");
