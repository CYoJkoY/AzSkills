#!/usr/bin/env node

import {createHash} from 'node:crypto';
import path from 'node:path';
import process from 'node:process';
import {fileURLToPath} from 'node:url';
import {cleanupSession, initialize, manifestPath, taskRoot} from './temp-manifest.ts';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'temp-manifest.ts');
let eventName = '';
let input: Record<string, unknown> = {};
let root = '';
let session = '';

function repairTool(): boolean {
  const tool = String(input.tool_name ?? '').split('.').at(-1) ?? '';
  if (/^(?:read_file|read_text_file|view_image)$/.test(tool)) return true;
  const payload = input.tool_input;
  const command = payload !== null && typeof payload === 'object' && 'cmd' in payload ? String(payload.cmd) : '';
  if (['clean', 'init'].some((action) => command.trim() === 'node ' + JSON.stringify(script) + ' ' + action + ' ' + JSON.stringify(session))) return true;
  if (tool === 'apply_patch' && root && session) {
    const patch = typeof payload === 'string' ? payload : payload !== null && typeof payload === 'object' && 'input' in payload ? String(payload.input) : '';
    const headers = patch.split('\n').filter((line) => /^\*\*\* (?:Add|Update|Delete|Move)/.test(line));
    return headers.length === 1 && headers[0] === '*** Update File: ' + manifestPath(root, session).replaceAll('\\', '/');
  }
  return false;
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
  const parent = child ? input.session_id : null;
  session = child ? 'agent-' + createHash('sha256').update(input.session_id + '\0' + input.agent_id).digest('hex') : input.session_id;
  root = input.cwd;
  root = await taskRoot(root, session, parent);
  if (eventName === 'Stop') {
    await cleanupSession(root, session, parent);
    process.stdout.write(JSON.stringify({continue: true}) + '\n');
    return;
  }
  const manifest = await initialize(root, session);
  const command = 'node ' + JSON.stringify(script) + ' add ' + JSON.stringify(session) + ' <relative-path> [file|directory]';
  const context = 'Temporary-file manifest is required for this session: ' + manifest + '. Before creating each disposable artifact, register its exact path using ' + command + ' from ' + root + '. Register directories and their children individually. Only new task-owned paths inside this root may be registered; keep deliverables out of the manifest. The Stop hook cleans registered entries, verifies their absence, and deletes the manifest last. Unknown directory contents or any failure retain the manifest and block completion. Stop writers before cleanup. Paths in nested development worktrees must also be relative to this task root.';
  const childRule = child ? ' This child manifest is isolated from the parent and siblings; child Stop cleans only this manifest. The parent Stop also collects unfinished child manifests after all child writers have stopped.' : ' Wait for all child agents and stop their writers before the parent Stop collects child manifests.';
  process.stdout.write(JSON.stringify({continue: true, hookSpecificOutput: {hookEventName: eventName, additionalContext: context + childRule}}) + '\n');
}

main().catch((error: unknown) => {
  const reason = 'Temporary-file cleanup is incomplete; keep the manifest and resolve the error before finishing: ' + (error instanceof Error ? error.message : String(error));
  if (eventName === 'Stop') process.stdout.write(JSON.stringify(input.stop_hook_active === true ? {continue: false, stopReason: reason} : {decision: 'block', reason}) + '\n');
  else if (eventName === 'PreToolUse') process.stdout.write(JSON.stringify({hookSpecificOutput: {hookEventName: 'PreToolUse', permissionDecision: repairTool() ? 'allow' : 'deny', permissionDecisionReason: reason + ' New artifact creation is suspended. Read the affected file, patch its exact manifest path, or run the supplied helper init/clean command to repair the manifest; retry after recovery.'}}) + '\n');
  else {
    process.stderr.write(reason + '\n');
    process.exitCode = 1;
  }
});
