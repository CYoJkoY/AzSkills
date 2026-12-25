#!/usr/bin/env node

import path from 'node:path';
import process from 'node:process';
import {fileURLToPath} from 'node:url';
import {context, readStdin, type HookResult} from '../../hooks/hook-result.ts';
import {reclaimMergedBranches} from './branch-cleanup.ts';
import {artifactPrefix, cleanupOffline, cleanupSession, initialize, offlineRoots, sweepAbandoned, taskOwner} from './temp-manifest.ts';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'temp-manifest.ts');

function helperCommand(session: string, action: string): string {
  const quotedScript = "'" + script.replaceAll("'", "''") + "'";
  const quotedSession = "'" + session.replaceAll("'", "''") + "'";
  return 'node ' + quotedScript + ' ' + action + ' ' + quotedSession;
}

/**
 * Initializes, cleans, or re-announces the temporary-file manifest for one
 * hook event. It fails open: a maintenance error keeps the recovery commands
 * on stderr and lets the turn continue.
 */
export async function temporaryFilesStep(raw: string): Promise<HookResult> {
  const state = {root: '', session: ''};
  try {
    return await run(raw, state);
  } catch (error: unknown) {
    const reason = 'Temporary-file maintenance incomplete; preserve recovery records and retry when the reported path is available: ' + (error instanceof Error ? error.message : String(error));
    const recovery = state.root && state.session.trim() && Buffer.byteLength(state.session) <= 120
      ? '\nFrom ' + state.root + ':\n' + ['inspect', 'clean', 'recover-lock'].map((action) => helperCommand(state.session, action)).join('\n')
      : '';
    return {stdout: {continue: true}, stderr: reason + recovery};
  }
}

async function run(raw: string, state: {root: string; session: string}): Promise<HookResult> {
  const event: unknown = JSON.parse(raw);
  if (event === null || typeof event !== 'object' || !('hook_event_name' in event)) throw new Error('Missing hook event.');
  const input = event as Record<string, unknown>;
  const eventName = String(input.hook_event_name);
  if (!['SessionStart', 'UserPromptSubmit', 'SubagentStart', 'PreToolUse', 'Stop'].includes(eventName)) return {};
  if (typeof input.cwd !== 'string' || typeof input.session_id !== 'string') throw new Error('Temporary files require cwd and session_id.');
  const child = typeof input.agent_id === 'string' && input.agent_id.trim() !== '';
  if (eventName === 'SubagentStart' && !child) throw new Error('SubagentStart requires agent_id for isolated temporary ownership.');
  const session = child ? String(input.agent_id) : input.session_id;
  state.root = input.cwd;
  state.session = session;
  const owner = await taskOwner(input.cwd, session, child && input.session_id !== session ? input.session_id : null);
  state.root = owner.root;
  const parent = owner.parent;
  const warnings: string[] = [];
  if (!child && ['SessionStart', 'UserPromptSubmit', 'Stop'].includes(eventName)) {
    warnings.push(...await reclaimMergedBranches(owner.root));
  }
  if (!child && (eventName === 'SessionStart' || eventName === 'UserPromptSubmit')) {
    try {
      const report = await sweepAbandoned(owner.root, session);
      warnings.push(...report.warnings);
    } catch (error) {
      warnings.push('Cross-session cleanup could not run: ' + (error instanceof Error ? error.message : String(error)));
    }
  }
  if (eventName === 'Stop') {
    await cleanupSession(owner.root, session, parent);
    const unresolved = input.stop_hook_active === true ? [] : await unresolvedLeftovers(owner.root, session);
    if (unresolved.length > 0) {
      return {stdout: {decision: 'block', reason: stopReason(unresolved, session)}, ...(warnings.length ? {stderr: warnings.map((warning) => 'Temporary sweep warning: ' + warning).join('\n')} : {})};
    }
    return {stdout: {continue: true}, ...(warnings.length ? {stderr: warnings.map((warning) => 'Temporary sweep warning: ' + warning).join('\n')} : {})};
  }
  const manifest = await initialize(owner.root, session, false);
  if (eventName === 'PreToolUse') return {stdout: {continue: true}};
  const command = helperCommand(session, 'add') + ' <relative-path> [file|directory]';
  const text = 'Temporary-file manifest for this session: ' + manifest + '. Before creating each disposable artifact, register its exact path using ' + command + ' from ' + owner.root + '. Every top-level artifact name must start with ' + artifactPrefix(session) + ' to prevent overlapping session ownership. Register directories and their children individually. Only new task-owned paths inside this root may be registered; keep deliverables out of the manifest. The Stop hook checks only entries marked present, records missing or successfully removed paths as absent, skips absent entries, and deletes the manifest last. Register an absent path again before recreating it. Leftover manifests from an interrupted conversation in this root are swept automatically at session start and on each prompt: an inactive session is reclaimed, an active one is skipped, and a failed sweep keeps its recovery records for retry. Cleanup failures retain recovery records and report a warning without blocking development or ending the session. Stop writers before cleanup. After the final verification or build, before delivery, remove the registered artifacts with ' + helperCommand(session, 'clean') + ' or delete them, and confirm each path is absent; Stop is the safety net, not the cleanup plan. Paths in nested development worktrees must also be relative to this task root.';
  const childRule = parent !== null ? ' This child manifest is isolated from the parent and siblings; child Stop cleans only this manifest. The parent Stop also collects unfinished child manifests after all child writers have stopped.' : ' Wait for all child agents and stop their writers before the parent Stop collects child manifests.';
  const ignoredRule = ' A repository .gitignore match is optional permission, not a cleanup requirement. If a specific ignored path is confirmed disposable, you may remove it without asking using ' + helperCommand(session, 'remove-ignored') + ' <relative-path>. Do not sweep ignored paths, and never put existing files in the manifest.';
  const result = context(eventName, text + childRule + ignoredRule);
  return warnings.length ? {...result, stderr: warnings.map((warning) => 'Temporary sweep warning: ' + warning).join('\n')} : result;
}

/**
 * Cleans verifiable leftovers from earlier sessions in the task root and
 * returns what still could not be proven disposable. The Stop hook interrupts
 * once; a repeated Stop with stop_hook_active set reports instead of looping.
 */
async function unresolvedLeftovers(root: string, session: string): Promise<string[]> {
  const unresolved: string[] = [];
  for (const candidate of await offlineRoots(root)) {
    const report = await cleanupOffline(candidate, session);
    if (report.kept > 0) unresolved.push(candidate + ': ' + report.kept + ' temporary path(s) could not be proven disposable');
    unresolved.push(...report.warnings);
  }
  return unresolved;
}

function stopReason(unresolved: readonly string[], session: string): string {
  return 'Temporary-file cleanup is unresolved:\n' + unresolved.join('\n')
    + '\nInspect the exact paths. Remove registered artifacts with ' + helperCommand(session, 'clean') + ', and register a new temporary path before creating it. Do not leave these files behind.';
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await temporaryFilesStep(await readStdin());
  if (result.stdout !== undefined) process.stdout.write(JSON.stringify(result.stdout) + '\n');
  if (result.stderr !== undefined) process.stderr.write(result.stderr + '\n');
}
