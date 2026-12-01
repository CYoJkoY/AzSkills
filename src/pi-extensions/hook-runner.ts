/**
 * Shared plumbing for the Pi extensions.
 *
 * AzSkills already ships its guards, pointer hooks and delivery-loop hooks as small
 * standalone scripts: they read one JSON event on stdin and answer with the JSON
 * shape that the Codex host understands. A Pi extension gets the same events in a
 * different form, so instead of porting the logic (and letting the two copies drift
 * apart) each extension translates the Pi event into the Codex event, runs the same
 * script and translates the answer back. There is exactly one implementation of
 * every rule, and the tests in `test-pi-extensions.ts` exercise it through Pi.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Where an extension lives, expressed in the two roots the hook scripts need. */
export interface HookLocation {
  /**
   * Directory that mirrors the repository layout: `plugins/` and `src/` sit directly
   * below it. Inside the repository that is the repository root; inside the Pi package
   * it is the packaged `extensions/` directory.
   */
  readonly mirror: string;
  /**
   * Directory that holds `skills/`. `PLUGIN_ROOT` is set to it so the pointer hooks can
   * name the skill file they want the agent to open: the repository root, or the Pi
   * package root one level above `extensions/`.
   */
  readonly packageRoot: string;
}

/**
 * Resolve the hook roots from an extension's `import.meta.url`.
 *
 * The Pi package copies `src/pi-extensions/` to `extensions/src/pi-extensions/`, so the
 * layout below the extension is identical in both places and only the roots differ.
 */
export function hookLocation(metaUrl: string): HookLocation {
  const mirror = path.resolve(path.dirname(fileURLToPath(metaUrl)), '..', '..');
  const parent = path.resolve(mirror, '..');
  return { mirror, packageRoot: existsSync(path.join(parent, 'skills')) ? parent : mirror };
}

export interface HookRunOptions {
  /** Extra process arguments, for the hooks that take a plugin id. */
  readonly args?: readonly string[];
  /** Working directory for the hook; defaults to the Pi session directory. */
  readonly cwd?: string;
  /** Overrides `PLUGIN_ROOT`, for the hooks that expect a plugin directory rather than a root. */
  readonly pluginRoot?: string;
  readonly timeoutMs?: number;
}

/** Boundary a hook may take to finish; guards are fast, the Godot checker is not. */
const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * Run one hook script with a Codex-shaped event and return its JSON answer.
 *
 * A hook that finds nothing exits silently or exits non-zero; both mean "no opinion",
 * which Pi expresses as `undefined`. Every guard therefore fails open here exactly as
 * it does in Codex, where a hook error never blocks a tool call.
 */
export function runHook(
  location: HookLocation,
  script: string,
  event: Readonly<Record<string, unknown>>,
  options: HookRunOptions = {},
): Record<string, unknown> | null {
  const file = path.join(location.mirror, ...script.split('/'));
  if (!existsSync(file)) return null;
  const result = spawnSync(process.execPath, [file, ...(options.args ?? [])], {
    input: JSON.stringify(event),
    encoding: 'utf8',
    cwd: options.cwd ?? location.packageRoot,
    env: {
      ...process.env,
      PLUGIN_ROOT: options.pluginRoot ?? location.packageRoot,
      PLUGIN_DATA: process.env.PLUGIN_DATA ?? path.join(os.tmpdir(), 'azskills-pi-extensions'),
    },
    timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    maxBuffer: 8 * 1024 * 1024,
    windowsHide: true,
  });
  if (result.error || result.status !== 0) return null;
  const stdout = result.stdout.trim();
  if (stdout === '') return null;
  try {
    const parsed: unknown = JSON.parse(stdout);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** `hookSpecificOutput.additionalContext`: the text a pointer hook wants in context. */
export function additionalContext(payload: Record<string, unknown> | null): string | null {
  const specific = record(payload?.hookSpecificOutput);
  const text = specific?.additionalContext;
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (trimmed === '') return null;
  // A wrapper with no prose inside is noise, not context: the taste recipe answers
  // every prompt with a tag even when this prompt has nothing to steer.
  return trimmed.replace(/<[^>]+>/g, '').trim() === '' ? null : trimmed;
}

/** A `PreToolUse` denial, which Pi expresses by blocking the call with a reason. */
export function blockReason(payload: Record<string, unknown> | null): string | null {
  const specific = record(payload?.hookSpecificOutput);
  if (specific?.permissionDecision !== 'deny') return null;
  const reason = specific.permissionDecisionReason;
  return typeof reason === 'string' && reason.trim() !== '' ? reason.trim() : null;
}

/** A `Stop`/`PostToolUse`-style `{decision: "block", reason}` answer. */
export function decisionReason(payload: Record<string, unknown> | null): string | null {
  if (!payload || payload.decision !== 'block') return null;
  const reason = payload.reason;
  return typeof reason === 'string' && reason.trim() !== '' ? reason.trim() : null;
}

/**
 * Structural mirrors of the Pi extension API.
 *
 * The package is not a dependency of this repository, so the types are declared here
 * instead of imported. They describe only what the extensions use; Pi provides the
 * real implementations at runtime.
 */
export interface PiMessage {
  readonly customType: string;
  readonly content: string;
  readonly display: boolean;
}

export interface PiSessionManager {
  getSessionId(): string;
}

export interface PiExtensionContext {
  readonly cwd: string;
  readonly sessionManager: PiSessionManager;
}

export interface PiSendMessageOptions {
  readonly deliverAs?: 'steer' | 'followUp' | 'nextTurn';
  readonly triggerTurn?: boolean;
}

export interface PiToolCallEvent {
  readonly toolName: string;
  readonly input: Record<string, unknown>;
}

export interface PiToolResultEvent {
  readonly toolName: string;
  readonly input: Record<string, unknown>;
  readonly isError: boolean;
}

export interface PiBeforeAgentStartEvent {
  readonly messageType: 'user' | 'custom';
  readonly prompt?: string;
}

/** `agent_before_settle` and `turn_end` share Pi's boundary shape. */
export interface PiBoundaryEvent {
  readonly entries: readonly unknown[];
  readonly continue: boolean;
  readonly outcome: 'completed' | 'aborted' | 'error';
  readonly context: { readonly messages?: readonly unknown[] };
}

export interface PiExtensionApi {
  on<E>(name: string, handler: (event: E, context: PiExtensionContext) => unknown): void;
  sendMessage(message: PiMessage, options?: PiSendMessageOptions): void;
}

/** Invisible marker so the delivery extension can recognize its own injected entries. */
export const DELIVERY_CONTINUATION = 'azskills-delivery-continuation';

/** Text of the last assistant message, for the hooks that expect a reply to inspect. */
export function lastAssistantText(messages: readonly unknown[] | undefined): string {
  if (!messages) return '';
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = record(messages[index]);
    if (message?.role !== 'assistant') continue;
    const content = message.content;
    if (typeof content === 'string') return content;
    if (!Array.isArray(content)) return '';
    return content
      .map((part) => (record(part)?.type === 'text' && typeof record(part)?.text === 'string' ? String(record(part)?.text) : ''))
      .join('');
  }
  return '';
}
