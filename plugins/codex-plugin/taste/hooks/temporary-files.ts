#!/usr/bin/env node

import path from 'node:path';
import process from 'node:process';
import {fileURLToPath} from 'node:url';
import {artifactPrefix, cleanupSession, initialize, taskOwner} from './temp-manifest.ts';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'temp-manifest.ts');
let eventName = '';
let input: Record<string, unknown> = {};
let root = '';
let session = '';

function helperCommand(action: string): string {
  const quotedScript = "'" + script.replaceAll("'", "''") + "'";
  const quotedSession = "'" + session.replaceAll("'", "''") + "'";
  return 'node ' + quotedScript + ' ' + action + ' ' + quotedSession;
}

async function main(): Promise<void> {
  let raw = '';
  for await (const chunk of process.stdin) raw += String(chunk);
  const event: unknown = JSON.parse(raw);
  if (event === null || typeof event !== 'object' || !('hook_event_name' in event)) throw new Error('Missing hook event.');
  input = event as Record<string, unknown>;
  eventName = String(input.hook_event_name);
  if (!['SessionStart', 'UserPromptSubmit', 'SubagentStart', 'PreToolUse', 'Stop'].includes(eventName)) return;
  if (typeof input.cwd !== 'string' || typeof input.session_id !== 'string') throw new Error('Temporary files require cwd and session_id.');
  const child = typeof input.agent_id === 'string' && input.agent_id.trim() !== '';
  if (eventName === 'SubagentStart' && !child) throw new Error('SubagentStart requires agent_id for isolated temporary ownership.');
  session = child ? String(input.agent_id) : input.session_id;
  root = input.cwd;
  const owner = await taskOwner(root, session, child && input.session_id !== session ? input.session_id : null);
  root = owner.root;
  const parent = owner.parent;
  if (eventName === 'Stop') {
    await cleanupSession(root, session, parent);
    process.stdout.write(JSON.stringify({continue: true}) + '\n');
    return;
  }
  const manifest = await initialize(root, session, false);
  if (eventName === 'PreToolUse') {
    process.stdout.write(JSON.stringify({continue: true}) + '\n');
    return;
  }
  const command = helperCommand('add') + ' <relative-path> [file|directory]';
  const context = 'Temporary-file manifest for this session: ' + manifest + '. Before creating each disposable artifact, register its exact path using ' + command + ' from ' + root + '. Every top-level artifact name must start with ' + artifactPrefix(session) + ' to prevent overlapping session ownership. Register directories and their children individually. Only new task-owned paths inside this root may be registered; keep deliverables out of the manifest. The Stop hook checks only entries marked present, records missing or successfully removed paths as absent, skips absent entries, and deletes the manifest last. Register an absent path again before recreating it. Cleanup failures retain recovery records and report a warning without blocking development or ending the session. Stop writers before cleanup. After the final verification or build, before delivery, remove the registered artifacts with ' + helperCommand('clean') + ' or delete them, and confirm each path is absent; Stop is the safety net, not the cleanup plan. Paths in nested development worktrees must also be relative to this task root.';
  const childRule = parent !== null ? ' This child manifest is isolated from the parent and siblings; child Stop cleans only this manifest. The parent Stop also collects unfinished child manifests after all child writers have stopped.' : ' Wait for all child agents and stop their writers before the parent Stop collects child manifests.';
  process.stdout.write(JSON.stringify({continue: true, hookSpecificOutput: {hookEventName: eventName, additionalContext: context + childRule}}) + '\n');
}

main().catch((error: unknown) => {
  const reason = 'Temporary-file maintenance incomplete; preserve recovery records and retry when the reported path is available: ' + (error instanceof Error ? error.message : String(error));
  const recovery = root && session.trim() && Buffer.byteLength(session) <= 120
    ? '\nFrom ' + root + ':\n' + ['inspect', 'clean', 'recover-lock'].map(helperCommand).join('\n')
    : '';
  process.stderr.write(reason + recovery + '\n');
  process.stdout.write(JSON.stringify({continue: true}) + '\n');
});
