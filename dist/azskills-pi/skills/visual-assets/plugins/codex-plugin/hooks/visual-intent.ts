#!/usr/bin/env node
/*
 * Codex UserPromptSubmit shell over the host-neutral visual pointer.
 *
 * All the judgement lives in `src/guards/visual-intent.ts`, shared with the Pi
 * extension so the two hosts cannot drift. This file only translates the Codex
 * hook envelope into a call on that core and back: it reads the plugin id from
 * argv and the prompt from stdin, asks the core, and writes the Codex JSON.
 *
 * It fails safe: an unknown plugin, unparseable input, another hook event, or a
 * prompt that matches nothing writes no output at all, so the hook never
 * disturbs an unrelated turn.
 *
 * `PLUGIN_ROOT` stays here because it is the host's own variable; the core takes
 * the resolved root as a parameter.
 */

import fs from 'node:fs';
import process from 'node:process';
import { isVisualPlugin, visualPointer } from '../../../src/guards/visual-intent.ts';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readPrompt = (): string | null => {
  let raw: string;
  try {
    raw = fs.readFileSync(0, 'utf8');
  } catch {
    return null;
  }
  let event: unknown;
  try {
    event = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(event)) return null;
  if (event.hook_event_name !== 'UserPromptSubmit') return null;
  const prompt = event.prompt;
  return typeof prompt === 'string' ? prompt.trim() : null;
};

const pluginId = process.argv[2];
if (!isVisualPlugin(pluginId)) process.exit(0);

const prompt = readPrompt();
if (prompt === null) process.exit(0);

const context = visualPointer(pluginId, prompt, process.env.PLUGIN_ROOT ?? null);
if (context === null) process.exit(0);

process.stdout.write(JSON.stringify({
  continue: true,
  hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: context },
}) + '\n');
