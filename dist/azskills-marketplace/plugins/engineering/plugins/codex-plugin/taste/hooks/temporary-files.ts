#!/usr/bin/env node

import path from 'node:path';
import process from 'node:process';
import {fileURLToPath} from 'node:url';
import {cleanup, initialize} from './temp-manifest.ts';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'temp-manifest.ts');
let eventName = '';

async function main(): Promise<void> {
  let raw = '';
  for await (const chunk of process.stdin) raw += String(chunk);
  const event: unknown = JSON.parse(raw);
  if (event === null || typeof event !== 'object' || !('hook_event_name' in event)) throw new Error('Missing hook event.');
  const input = event as Record<string, unknown>;
  eventName = String(input.hook_event_name);
  if (!['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'Stop'].includes(eventName)) return;
  if (typeof input.cwd !== 'string' || typeof input.session_id !== 'string') throw new Error('Temporary files require cwd and session_id.');
  const root = input.cwd;
  const session = input.session_id;
  if (eventName === 'Stop') {
    await cleanup(root, session);
    process.stdout.write(JSON.stringify({continue: true}) + '\n');
    return;
  }
  const manifest = await initialize(root, session);
  const command = 'node ' + JSON.stringify(script) + ' add ' + JSON.stringify(session) + ' <relative-path> [file|directory]';
  const context = 'Temporary-file manifest is required for this session: ' + manifest + '. Before creating each disposable artifact, register its exact path using ' + command + ' from ' + root + '. Register directories and their children individually. Only new task-owned paths inside this root may be registered; keep deliverables out of the manifest. The Stop hook cleans registered entries, verifies their absence, and deletes the manifest last. Unknown directory contents or any failure retain the manifest and block completion. Stop writers before cleanup. Paths in nested development worktrees must also be relative to this task root.';
  process.stdout.write(JSON.stringify({continue: true, hookSpecificOutput: {hookEventName: eventName, additionalContext: context}}) + '\n');
}

main().catch((error: unknown) => {
  const reason = 'Temporary-file cleanup is incomplete; keep the manifest and resolve the error before finishing: ' + (error instanceof Error ? error.message : String(error));
  if (eventName === 'Stop') process.stdout.write(JSON.stringify({decision: 'block', reason}) + '\n');
  else if (eventName === 'PreToolUse') process.stdout.write(JSON.stringify({continue: true, hookSpecificOutput: {hookEventName: 'PreToolUse', additionalContext: reason + ' Use the available tools to repair the manifest or affected path; completion remains blocked until Stop succeeds.'}}) + '\n');
  else {
    process.stderr.write(reason + '\n');
    process.exitCode = 1;
  }
});
