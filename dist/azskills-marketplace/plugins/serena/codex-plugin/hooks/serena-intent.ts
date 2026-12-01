#!/usr/bin/env node
/*
 * Codex UserPromptSubmit shell over the host-neutral Serena intent rule.
 *
 * All the judgement lives in `src/guards/serena-intent.ts`, shared with the Pi
 * extension so the two hosts cannot drift. This file only reads the Codex hook
 * envelope from stdin, resolves the skill path from `PLUGIN_ROOT`, calls the
 * core, and writes the Codex JSON envelope to stdout.
 *
 * It stays silent on anything unrelated: unparseable input, an unknown event,
 * a non-string prompt, or a prompt the core does not match.
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { serenaIntentContext } from "../../../../src/guards/serena-intent.ts";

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
const skill = pluginRoot
  ? path.join(pluginRoot, "skills", "serena", "SKILL.md")
  : path.join("skills", "serena", "SKILL.md");
const context = serenaIntentContext(prompt, skill);
if (context === null) process.exit(0);

process.stdout.write(JSON.stringify({
  continue: true,
  hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: context },
}) + "\n");
