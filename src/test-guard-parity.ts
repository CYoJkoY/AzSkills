/*
 * Dual-host parity: the same input matrix, judged once through the Codex hook and
 * once through the Pi extension, must reach the same decision — allow, deny (with
 * the same reason) or inject (with the same text).
 *
 * This is the property the shared core exists for. The Codex hook is a protocol
 * shell over `src/guards/`; the Pi extension calls those same functions. If a rule
 * ever grows a host-specific branch, or a shell starts deciding instead of
 * translating, one of these rows diverges and the test names it.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PiExtensionApi, PiExtensionContext } from './pi-extensions/hook-runner.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scratch = await mkdtemp(path.join(tmpdir(), 'azskills-parity-'));

/**
 * One host-neutral decision, in the vocabulary both hosts share.
 *
 * `allow` means the call proceeds silently, `deny` blocks it with a reason, `inject`
 * lets it proceed while adding text to the model's context, and `none` means the rule
 * had nothing to say at all.
 */
type Decision =
  | { kind: 'allow' }
  | { kind: 'deny'; reason: string }
  | { kind: 'inject'; text: string }
  | { kind: 'none' };

const normalize = (text: string): string => text.trim().replace(/\r\n/g, '\n');

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** Read a Codex hook payload as the shared decision vocabulary. */
function fromCodex(payload: Record<string, unknown> | null): Decision {
  if (payload === null) return { kind: 'none' };
  const specific = record(payload.hookSpecificOutput);
  if (specific?.permissionDecision === 'deny') {
    return { kind: 'deny', reason: normalize(String(specific.permissionDecisionReason ?? '')) };
  }
  if (payload.decision === 'block') {
    return { kind: 'deny', reason: normalize(String(payload.reason ?? '')) };
  }
  const context = specific?.additionalContext;
  if (typeof context === 'string' && normalize(context) !== '') return { kind: 'inject', text: normalize(context) };
  return { kind: 'allow' };
}

/** Read a Pi extension answer as the same vocabulary. */
function fromPi(value: unknown): Decision {
  const answer = record(value);
  if (answer === null) return { kind: 'none' };
  if (answer.block === true) return { kind: 'deny', reason: normalize(String(answer.reason ?? '')) };
  const message = record(answer.message);
  if (typeof message?.content === 'string') return { kind: 'inject', text: normalize(message.content) };
  return { kind: 'allow' };
}

/** Run one Codex hook with a Codex-shaped event and read its answer. */
function runHook(
  script: string,
  event: Record<string, unknown> | string,
  env: Record<string, string> = {},
  args: readonly string[] = [],
): { decision: Decision; exit: number; stderr: string } {
  const result = spawnSync(process.execPath, [path.join(root, ...script.split('/')), ...args], {
    cwd: root,
    encoding: 'utf8',
    timeout: 120_000,
    input: typeof event === 'string' ? event : JSON.stringify(event),
    env: { ...process.env, ...env },
  });
  if (result.error) throw result.error;
  const stdout = result.stdout.trim();
  // A hook that stays silent has no opinion; that is `none`, not a failure.
  const payload = stdout === '' ? null : (JSON.parse(stdout) as Record<string, unknown>);
  return { decision: fromCodex(payload), exit: result.status ?? 1, stderr: result.stderr };
}

interface Fake {
  readonly api: PiExtensionApi;
  readonly handlers: Map<string, (event: unknown, context: PiExtensionContext) => unknown>;
  readonly messages: { content?: string }[];
}

/** Load an extension module the way Pi would, with a recording stand-in API. */
async function loadExtension(name: string): Promise<Fake> {
  const handlers = new Map<string, (event: unknown, context: PiExtensionContext) => unknown>();
  const messages: { content?: string }[] = [];
  const api: PiExtensionApi = {
    on(eventName, handler) {
      handlers.set(eventName, handler as (event: unknown, context: PiExtensionContext) => unknown);
    },
    sendMessage(message) {
      messages.push(message as { content?: string });
    },
  };
  const module = (await import(pathToFileURLModule(`./pi-extensions/${name}.ts`))) as {
    default: (value: PiExtensionApi) => void;
  };
  module.default(api);
  return { api, handlers, messages };
}

function pathToFileURLModule(relative: string): string {
  return new URL(relative, import.meta.url).href;
}

const context = (cwd: string, sessionId = 'parity-session'): PiExtensionContext => ({
  cwd,
  sessionManager: { getSessionId: () => sessionId },
});

const call = async (
  fake: Fake,
  eventName: string,
  event: Record<string, unknown>,
  cwd: string,
): Promise<Decision> => {
  const handler = fake.handlers.get(eventName);
  assert.ok(handler, 'The extension registers ' + eventName);
  const before = fake.messages.length;
  const answer = fromPi(await Promise.resolve(handler(event, context(cwd))));
  if (answer.kind !== 'none') return answer;
  // Pi has no `additionalContext` for a tool event, so a note that Codex injects in
  // the hook payload arrives as a `sendMessage` entry instead. Both are the same
  // decision: the call proceeds and the model sees the text.
  if (fake.messages.length > before) {
    const text = normalize(String(fake.messages[fake.messages.length - 1]?.content ?? ''));
    return text === '' ? { kind: 'allow' } : { kind: 'inject', text };
  }
  return answer;
};

/** Prompt-side text the taste hook injects, which rides along in every engineering message. */
const steerText = async (prompt: string, sessionId = 'parity-session'): Promise<string> => {
  const dataDirectory = path.join(scratch, 'steer-' + sessionId);
  const hook = runHook(
    'plugins/codex-plugin/taste/hooks/steer.ts',
    { hook_event_name: 'UserPromptSubmit', prompt, session_id: sessionId, turn_id: `${sessionId}#prompt` },
    { PLUGIN_DATA: dataDirectory },
  );
  return hook.decision.kind === 'inject' ? hook.decision.text : '';
};

let rows = 0;

/**
 * The observable outcome of a decision.
 *
 * A host that has nothing to say may answer explicitly (`{continue: true}` under Codex)
 * or not at all (Pi returns `undefined`); both let the call proceed untouched, so the
 * comparison treats them as one outcome. A block reason and injected text must still
 * match byte for byte.
 */
const outcome = (decision: Decision): Decision =>
  decision.kind === 'none' || decision.kind === 'allow' ? { kind: 'allow' } : decision;

const same = (label: string, codex: Decision, pi: Decision): void => {
  rows += 1;
  assert.deepEqual(
    outcome(pi),
    outcome(codex),
    'Codex and Pi disagree on ' + label + '\n  codex: ' + JSON.stringify(codex) + '\n  pi: ' + JSON.stringify(pi),
  );
};

try {
  // --- PowerShell 7 guard: engineering, shell tools -----------------------
  const engineering = await loadExtension('engineering');
  const shellPrompts: [string, string][] = [
    ['windows powershell', 'powershell.exe -NoProfile -Command "Get-ChildItem"'],
    ['powershell 7', 'pwsh -NoLogo -NoProfile -Command "Get-ChildItem"'],
    ['powershell 7 long form', 'pwsh.exe -Command "Get-ChildItem"'],
    ['posix shell', 'ls -la && grep -r foo . | head'],
    ['empty command', ''],
    ['cmdlets, not a shell binary', 'Get-ChildItem -Recurse | Select-Object Name'],
  ];
  for (const [label, command] of shellPrompts) {
    const codex = runHook('plugins/codex-plugin/hooks/powershell-guard.ts', {
      hook_event_name: 'PreToolUse',
      tool_name: 'Bash',
      tool_input: { command },
    }).decision;
    const pi = await call(engineering, 'tool_call', { toolName: 'bash', input: { command } }, root);
    same('the PowerShell guard for ' + label, codex, pi);
  }

  // --- Visual pointer + taste steer: engineering, before_agent_start ------
  const prompts: [string, string][] = [
    ['a design request', 'Please design the interface and the design tokens for this dashboard'],
    ['an asset request', 'Generate a set of product photographs for the launch page assets'],
    ['a production request', 'Produce the final video cut from the storyboard for production'],
    ['a short prompt', 'design'],
    ['an unrelated request', 'Run the unit tests'],
    ['an empty prompt', ''],
  ];
  for (const [label, prompt] of prompts) {
    // Codex joins the three visual hooks with the taste steer; the extension must
    // produce the same parts in the same order.
    const parts: string[] = [];
    for (const family of ['design', 'visual-assets', 'visual-production']) {
      const hook = runHook(
        'plugins/codex-plugin/hooks/visual-intent.ts',
        { hook_event_name: 'UserPromptSubmit', prompt },
        { PLUGIN_ROOT: root },
        [family],
      ).decision;
      if (hook.kind === 'inject' && !parts.includes(hook.text)) parts.push(hook.text);
    }
    const steer = await steerText(prompt);
    if (steer !== '') parts.push(steer);
    const codex: Decision = parts.length === 0 ? { kind: 'none' } : { kind: 'inject', text: parts.join('\n\n') };
    const pi = await call(engineering, 'before_agent_start', { messageType: 'user', prompt }, root);
    same('the visual pointer and taste steer for ' + label, codex, pi);
  }

  // --- Serena intent ------------------------------------------------------
  const serena = await loadExtension('serena');
  const serenaPrompts: [string, string][] = [
    ['a symbol request', 'Find all references to the parseConfig symbol and show the call chain'],
    ['an impact request', 'What breaks if I rename this function across the codebase?'],
    ['an unrelated request', 'Write the release notes for this version'],
  ];
  for (const [label, prompt] of serenaPrompts) {
    const codex = runHook(
      'plugins/serena/codex-plugin/hooks/serena-intent.ts',
      { hook_event_name: 'UserPromptSubmit', prompt },
      { PLUGIN_ROOT: path.join(root, 'plugins', 'serena') },
    ).decision;
    const pi = await call(serena, 'before_agent_start', { messageType: 'user', prompt }, root);
    same('the Serena pointer for ' + label, codex, pi);
  }

  // --- ScriptCat intent and MCP guard ------------------------------------
  const scriptcat = await loadExtension('scriptcat-mod-dev');
  const scriptcatPrompts: [string, string][] = [
    ['an sctl request', 'Use sctl to click the login button in the browser tab'],
    ['a userscript request', 'Write a userscript that hides the cookie banner on this site'],
    ['an unrelated request', 'Summarize the open pull requests'],
  ];
  for (const [label, prompt] of scriptcatPrompts) {
    const codex = runHook(
      'plugins/scriptcat-mod-dev/codex-plugin/hooks/scriptcat-intent.ts',
      { hook_event_name: 'UserPromptSubmit', prompt },
      { PLUGIN_ROOT: path.join(root, 'plugins', 'scriptcat-mod-dev') },
    ).decision;
    const pi = await call(scriptcat, 'before_agent_start', { messageType: 'user', prompt }, root);
    same('the ScriptCat pointer for ' + label, codex, pi);
  }
  const scriptcatCalls: [string, string, Record<string, unknown>][] = [
    ['a destructive cookie call without confirm', 'mcp__scriptcat__cookies', { action: 'rm', confirm: false }],
    ['a read-only cookie call', 'mcp__scriptcat__cookies', { action: 'get' }],
    ['a confirmed removal', 'mcp__scriptcat__cookies', { action: 'rm', confirm: true }],
    ['a shell daemon stop', 'Bash', { command: 'sctl daemon stop' }],
    ['an unrelated shell command', 'Bash', { command: 'pwsh -NoLogo -Command "Get-ChildItem"' }],
    ['an unrelated MCP tool', 'mcp__other__thing', { action: 'get' }],
  ];
  for (const [label, toolName, toolInput] of scriptcatCalls) {
    const codex = runHook('plugins/scriptcat-mod-dev/codex-plugin/hooks/scriptcat-guard.ts', {
      hook_event_name: 'PreToolUse',
      tool_name: toolName,
      tool_input: toolInput,
    }).decision;
    const piTool = toolName === 'Bash' ? 'bash' : toolName;
    const pi = await call(scriptcat, 'tool_call', { toolName: piTool, input: toolInput }, root);
    same('the ScriptCat guard for ' + label, codex, pi);
  }

  // --- Godot 3.x guard ----------------------------------------------------
  const godot = await loadExtension('godot-3-dev');
  const godotEnv = { PLUGIN_ROOT: path.join(root, 'plugins', 'godot-3-dev') };
  // The guard reads `cwd` from the event, so both hosts judge the same directory.
  const godotCases: [string, string, Record<string, unknown>, Record<string, unknown>][] = [
    ['a non-Godot write', 'Write', { file_path: 'notes.md', content: '# Notes' }, { path: 'notes.md', content: '# Notes' }],
    ['a Godot 4.x construct', 'Write', { file_path: 'scenes/player.gd', content: 'extends CharacterBody2D\n' }, { path: 'scenes/player.gd', content: 'extends CharacterBody2D\n' }],
    ['a clean 3.x script', 'Write', { file_path: 'scenes/hud.gd', content: 'extends KinematicBody2D\n' }, { path: 'scenes/hud.gd', content: 'extends KinematicBody2D\n' }],
    ['an edit adding a 4.x construct', 'Edit', { file_path: 'scenes/hud.gd', new_string: 'extends Node2D\nvar x := 1\n' }, { path: 'scenes/hud.gd', edits: [{ oldText: 'a', newText: 'extends Node2D\nvar x := 1\n' }] }],
  ];
  for (const [label, codexTool, codexInput, piInput] of godotCases) {
    const codex = runHook(
      'plugins/godot-3-dev/codex-plugin/hooks/godot3-guard.ts',
      { hook_event_name: 'PreToolUse', tool_name: codexTool, tool_input: codexInput, cwd: root },
      godotEnv,
    ).decision;
    const piTool = codexTool === 'Write' ? 'write' : 'edit';
    const pi = await call(godot, 'tool_call', { toolName: piTool, input: piInput }, root);
    same('the Godot guard for ' + label, codex, pi);
  }

  console.log(
    'Guard parity passed: ' + rows + ' rows judged identically by the Codex hook and the Pi extension (PowerShell 7, visual pointer, taste steer, Serena, ScriptCat intent and guard, Godot 3.x).',
  );
} finally {
  await rm(scratch, { recursive: true, force: true });
}