/**
 * Shared plumbing for the Pi extensions: the Pi API surface they use, and the
 * three small translations Pi needs and the Codex hooks did not.
 *
 * Every rule lives in `src/guards/`, so an extension calls the same function a
 * Codex hook calls. There is no external process here: an extension never spawns
 * a hook script and never speaks the Codex JSON envelope, which means a rule can
 * only change in one place and both hosts pick it up.
 */
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Resolve the directories an extension needs from its own `import.meta.url`.
 *
 * The Pi package copies `src/pi-extensions/` to `extensions/src/pi-extensions/`, so
 * the layout below an extension is identical in both places and only the roots
 * differ.
 */
export interface ExtensionRoots {
  /**
   * Directory that mirrors the repository layout: `plugins/` and `src/` sit directly
   * below it. Inside the repository that is the repository root; inside the Pi package
   * it is the packaged `extensions/` directory.
   */
  readonly mirror: string;
  /**
   * Directory that holds `skills/`. Pointers name the skill file below it: the
   * repository root, or the Pi package root one level above `extensions/`.
   */
  readonly skillRoot: string;
}

export function extensionRoots(metaUrl: string): ExtensionRoots {
  const mirror = path.resolve(path.dirname(fileURLToPath(metaUrl)), '..', '..');
  const parent = path.resolve(mirror, '..');
  return { mirror, skillRoot: existsSync(path.join(parent, 'skills')) ? parent : mirror };
}

/** A directory below `mirror`, addressed with forward slashes in source. */
export function mirrorPath(roots: ExtensionRoots, relative: string): string {
  return path.join(roots.mirror, ...relative.split('/'));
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
  /** Pi-only capability: a custom tool the model can call. */
  registerTool?(definition: PiToolRegistration): void;
  /** Pi-only capability: a slash command the user can type. */
  registerCommand?(name: string, definition: PiCommandRegistration): void;
}

/** A custom tool definition, as `pi.registerTool` accepts it. */
export interface PiToolRegistration {
  readonly name: string;
  readonly description: string;
  readonly parameters?: unknown;
  readonly execute: (toolCallId: string, params: Record<string, unknown>) => unknown;
  readonly [key: string]: unknown;
}

/** A slash command definition, as `pi.registerCommand` accepts it. */
export interface PiCommandRegistration {
  readonly description: string;
  readonly handler: (args: string, context: unknown) => unknown;
  readonly [key: string]: unknown;
}

/** Invisible marker so the delivery extension can recognize its own injected entries. */
export const DELIVERY_CONTINUATION = 'azskills-delivery-continuation';

/** Pi exposes shell work as `bash` and `powershell`; guards inspect both. */
export const PI_SHELL_TOOLS: ReadonlySet<string> = new Set(['bash', 'powershell']);

/** Pi tool name → the tool name the Codex-era guards switch on. */
export const PI_TOOL_NAMES: Readonly<Record<string, string>> = {
  bash: 'Bash',
  write: 'Write',
  edit: 'Edit',
  apply_patch: 'apply_patch',
  multiedit: 'MultiEdit',
};

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Translate a Pi tool input into the shape the guards read.
 *
 * Pi names the target `path` and keeps edits in an `edits` array; the guards look for
 * `file_path` plus a `content`/`new_string` body. The new text is what the lexical
 * rules must inspect, so the edit replacements are joined into `new_string`.
 */
export function codexToolInput(toolName: string, input: Record<string, unknown>): Record<string, unknown> {
  const text = (value: unknown): string => (typeof value === 'string' ? value : '');
  if (toolName === 'bash') return { command: text(input.command) };
  const filePath = text(input.file_path ?? input.path ?? input.filePath);
  if (toolName === 'write') return { file_path: filePath, content: text(input.content) };
  if (toolName === 'edit') {
    const edits = Array.isArray(input.edits) ? input.edits : [];
    const added = edits.map((entry) => text(record(entry)?.newText)).join('\n');
    return { file_path: filePath, new_string: added };
  }
  return input;
}

/**
 * The text a pointer hook would have put in `additionalContext`.
 *
 * A wrapper with no prose inside is noise, not context: the taste recipe answers
 * every prompt with a tag even when this prompt has nothing to steer.
 */
export function usefulContext(text: string | null): string | null {
  if (text === null) return null;
  const trimmed = text.trim();
  if (trimmed === '') return null;
  return trimmed.replace(/<[^>]+>/g, '').trim() === '' ? null : trimmed;
}

/** Text of the last assistant message, for the stop rule to inspect. */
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