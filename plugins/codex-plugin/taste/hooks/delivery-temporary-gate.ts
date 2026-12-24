import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { isDeliveryBoundary } from '../../hooks/guard.ts';
import { bashCommand, isShellTool } from '../../hooks/guard.ts';
import { isRecord, permission, withDisposition, type HookResult } from '../../hooks/hook-result.ts';
import { cleanupOffline, offlineRoots } from './temp-manifest.ts';

/**
 * Runs before a commit, push, issue, pull request, or merge. Leftovers from
 * earlier sessions are cleaned when they are verifiable: registered exact
 * paths, or unregistered artifacts carrying the session's exact prefix that
 * are old, non-empty-directory-free, and outside any live session. Anything
 * unresolved is returned as a denial so delivery waits for inspection instead
 * of leaving garbage behind.
 */
export async function temporaryDeliveryGate(project: string, session: string, command: string): Promise<string | null> {
  if (!isDeliveryBoundary(command)) return null;
  const unresolved: string[] = [];
  for (const root of await offlineRoots(project)) {
    const report = await cleanupOffline(root, session);
    if (report.kept > 0) unresolved.push(root + ': ' + report.kept + ' temporary path(s) could not be proven disposable');
    unresolved.push(...report.warnings);
  }
  if (unresolved.length === 0) return null;
  const helper = path.join(path.dirname(fileURLToPath(import.meta.url)), 'temp-manifest.ts');
  return 'Temporary-file cleanup is unresolved, so delivery is blocked:\n' + unresolved.join('\n')
    + '\nInspect the exact paths, remove registered artifacts with `node ' + JSON.stringify(helper) + ' clean ' + JSON.stringify(session) + '`, and register any new temporary path before creating it.';
}

/** PreToolUse step: gates shell commands that record or publish delivery state. */
export async function temporaryGateStep(raw: string): Promise<HookResult> {
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!isRecord(input) || input.hook_event_name !== 'PreToolUse') return {};
  if (!isShellTool(typeof input.tool_name === 'string' ? input.tool_name : '')) return {};
  const command = bashCommand(input.tool_input);
  if (!isDeliveryBoundary(command)) return {};
  const cwd = typeof input.cwd === 'string' && path.isAbsolute(input.cwd) ? path.resolve(input.cwd) : null;
  const session = typeof input.session_id === 'string' && input.session_id.trim() ? input.session_id : null;
  if (cwd === null || session === null) {
    return withDisposition(permission('PreToolUse', 'deny', 'Temporary-file cleanup cannot be verified without a resolved project and session; delivery is blocked.'), 'delivery');
  }
  try {
    const reason = await temporaryDeliveryGate(cwd, session, command);
    return reason === null ? {} : withDisposition(permission('PreToolUse', 'deny', reason), 'delivery');
  } catch (error) {
    return withDisposition(permission('PreToolUse', 'deny', 'Temporary-file cleanup could not be verified; delivery is blocked: ' + (error instanceof Error ? error.message : String(error))), 'delivery');
  }
}
