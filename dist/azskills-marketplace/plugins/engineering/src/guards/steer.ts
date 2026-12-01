/*
 * Host-neutral GPT with Taste steering decisions.
 *
 * The Taste recipe injects one steering text per turn: the main guidance on
 * session start, the request guidance on a user prompt, the subagent guidance
 * when a child starts or reports, and an agent-result reminder when a
 * collaboration wait delivers pending mailbox input. Which route a turn belongs
 * to, whether that route already fired for the same child turn, and the exact
 * text wrapped for the model are the behaviour this module owns; the audit
 * trail is derived from the same decision.
 *
 * It holds no stdin, stdout, stderr, process arguments, environment, or exit
 * code, and it never touches the filesystem directly. The prompt sources, the
 * child-turn state directory, and the two file operations the decision depends
 * on (reading prompt/state files and recording the next state) all arrive as
 * parameters, the file access through a `SteerIo` the caller supplies. The
 * Codex hook shell and the Pi extension both ask this core, so the route rules
 * have one implementation and the two hosts cannot drift.
 */

import path from 'node:path';
import {normalizeLocalTool} from '../../plugins/codex-plugin/taste/hooks/local-tools.ts';
import {errorCode, errorMessage, isRecord} from '../runtime.ts';
import type {HookEvent} from '../types.ts';

export type Route = 'main' | 'user' | 'sub' | 'agent';
type HookEventName = 'SessionStart' | 'UserPromptSubmit' | 'SubagentStart' | 'PostToolUse';
type AgentInputKind = 'receipt' | 'mailbox';

export interface Classification {
  route: Route | null;
  reason: string;
}

export interface HookResponse {
  continue: true;
  hookSpecificOutput?: {
    hookEventName: string;
    additionalContext: string;
  };
}

interface ChildState {
  file: string;
  previous: string;
  state: {turnId: string; initialPending?: boolean};
}

/** The one record written to the audit log, or null when auditing is off. */
export interface HookAuditRecord {
  readonly event: string | null;
  readonly sessionId: string | null;
  readonly turnId: string | null;
  readonly agentId: string | null;
  readonly agentType: string | null;
  readonly tool: string | null;
  readonly normalizedTool: string | null;
  readonly toolUseId: string | null;
  readonly route: Route | null;
  readonly fallback: boolean;
  readonly reason: string;
  readonly emitted: boolean;
  readonly injected: boolean;
}

/** Host file access the Steer decision needs; the shell implements it with its own fs. */
export interface SteerIo {
  /** `fs.statSync`: whether the path is a directory. Throws when it cannot be inspected. */
  stat(location: string): {readonly directory: boolean};
  /** `fs.readFileSync(file, 'utf8')`. Throws when the file cannot be read. */
  readText(file: string): string;
  /** Create the parent directory, then write the file. Throws on failure. */
  writeText(file: string, text: string): void;
  /** Remove one file. Throws on failure. */
  removeFile(file: string): void;
}

/** The host-supplied inputs one Steer decision needs. */
export interface SteerOptions {
  /** Prompt sources: a directory holding the route files, or explicit text per route. */
  readonly prompts: string | Partial<Record<Route, string>>;
  /** Directory holding the child-turn records, or null when the host keeps none. */
  readonly dataDirectory?: string | null;
  /** Host file access for the prompt text and the child-turn records. */
  readonly io: SteerIo;
}

export class HookError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export const FALLBACK_ROUTES: ReadonlyMap<string, HookEventName> = new Map([['user', 'UserPromptSubmit'], ['sub', 'SubagentStart'], ['agent', 'PostToolUse']]);

export function fail(code: string, message: string): never {
  throw new HookError(code, message);
}

export function parseEvent(raw: unknown): HookEvent {
  let event: unknown = raw;
  if (typeof raw === 'string') {
    try {
      event = JSON.parse(raw);
    } catch (error) {
      // Preserve the original error object and its message; only the code is added.
      if (error !== null && typeof error === 'object') Object.assign(error, {code: 'INVALID_INPUT'});
      throw error;
    }
  }
  if (!isRecord(event)) fail('INVALID_INPUT', 'Expected a Codex hook event object');
  if (typeof event.hook_event_name !== 'string' || !event.hook_event_name) fail('MISSING_METADATA', 'stdin event is missing hook_event_name');
  return { ...event, hook_event_name: event.hook_event_name };
}

function agentInputKind(response: unknown): AgentInputKind | null {
  let value: unknown = response;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!isRecord(value) || value.timed_out !== false) return null;
  const status = value.status;
  if (isRecord(status) && Object.values(status).some((entry) => isRecord(entry) && typeof entry.completed === 'string')) return 'receipt';
  // Codex 0.162.1's collaboration wait wakes Main for pending mailbox input.
  // It is not a completion receipt; the reminder asks Main to reconcile input.
  return !Object.hasOwn(value, 'status') && value.message === 'Wait completed.' ? 'mailbox' : null;
}

function classify(event: HookEvent, knownChild = false): Classification {
  if (event.hook_event_name === 'SessionStart') return {route: 'main', reason: 'INJECTED'};
  if (event.hook_event_name === 'UserPromptSubmit') return {route: event.agent_id || knownChild ? 'sub' : 'user', reason: 'INJECTED'};
  if (event.hook_event_name === 'SubagentStart') return {route: 'sub', reason: 'INJECTED'};
  if (event.hook_event_name !== 'PostToolUse') return {route: null, reason: 'UNSUPPORTED_EVENT'};
  if (typeof event.tool_name !== 'string' || !event.tool_name) fail('MISSING_METADATA', 'PostToolUse event is missing tool_name');
  if (!normalizeLocalTool(event.tool_name)) return {route: null, reason: 'UNSUPPORTED_TOOL'};
  if (event.agent_id || knownChild) return {route: null, reason: 'CHILD_RESULT'};
  if (!Object.hasOwn(event, 'tool_response')) fail('MISSING_METADATA', 'wait_agent PostToolUse event is missing tool_response');
  const kind = agentInputKind(event.tool_response);
  return kind ? {route: 'agent', reason: kind === 'mailbox' ? 'MAILBOX_UPDATE' : 'INJECTED'} : {route: null, reason: 'NOT_COMPLETED'};
}

/** True when deciding this event needs the child-turn state directory. */
export function needsChildState(event: HookEvent): boolean {
  return event.hook_event_name === 'SubagentStart' || (event.hook_event_name === 'UserPromptSubmit' && Boolean(event.agent_id));
}

/** The synthetic event a fallback route stands for. */
export function fallbackEvent(route: Route | null): HookEvent {
  return {hook_event_name: FALLBACK_ROUTES.get(route ?? '') ?? ''};
}

function childState(event: HookEvent, dataDirectory: string | null, io: SteerIo): ChildState | null {
  const childId = event.agent_id || event.session_id;
  if (!dataDirectory || typeof childId !== 'string' || !childId) return null;
  const directory = path.join(dataDirectory, 'steer-start');
  // Windows can report ENOENT for a lookup beneath a regular file.
  for (const location of [dataDirectory, directory]) {
    let info;
    try {
      info = io.stat(location);
    } catch (error) {
      if (errorCode(error) === 'ENOENT') return null;
      fail('STATE_IO_FAILED', `Cannot read child identity at ${location}: ${errorMessage(error)}`);
    }
    if (!info.directory) fail('STATE_IO_FAILED', `Child identity requires a directory: ${location}`);
  }
  const file = path.join(directory, `${encodeURIComponent(childId)}.json`);
  const candidates = [file];
  // Existing installations used a parent/child key for the initial-turn record.
  if (event.agent_id && typeof event.session_id === 'string') {
    candidates.push(path.join(directory, `${encodeURIComponent(event.session_id)}--${encodeURIComponent(childId)}.json`));
  }
  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(io.readText(candidate));
      if (!isRecord(parsed) || typeof parsed.turnId !== 'string' || (Object.hasOwn(parsed, 'initialPending') && typeof parsed.initialPending !== 'boolean')) throw new Error('Invalid child-turn record');
      return {
        file,
        previous: candidate,
        state: {
          turnId: parsed.turnId,
          initialPending: typeof parsed.initialPending === 'boolean' ? parsed.initialPending : undefined,
        },
      };
    } catch (error) {
      if (errorCode(error) === 'ENOENT') continue;
      fail('STATE_IO_FAILED', `Cannot read child identity at ${candidate}: ${errorMessage(error)}`);
    }
  }
  return null;
}

function recordChild(file: string, state: {turnId: string; initialPending: boolean}, io: SteerIo, previous = file): void {
  try {
    io.writeText(file, JSON.stringify(state));
    if (previous !== file) io.removeFile(previous);
  } catch (error) {
    fail('STATE_IO_FAILED', `Cannot record child identity at ${file}: ${errorMessage(error)}`);
  }
}

export function selectRoute(event: unknown): Route | null {
  return classify(parseEvent(event)).route;
}

function routeOutput(route: Route, hookEventName: string, prompts: string | Partial<Record<Route, string>>, io: SteerIo): HookResponse {
  const file = typeof prompts === 'object' ? prompts[route] : path.join(prompts, route === 'main' ? '../recipe/main.md' : `${route}-steer.md`);
  if (file === undefined) fail('MISSING_SOURCE', `No ${route} Steer source is configured`);
  let text: string;
  try {
    text = io.readText(file).trim();
  } catch (error) {
    fail('MISSING_SOURCE', `Cannot read the ${route} Steer at ${file}: ${errorMessage(error)}`);
  }
  if (!text) fail('MISSING_SOURCE', `The ${route} Steer file is empty: ${file}`);
  return {continue: true, hookSpecificOutput: {
    hookEventName,
    additionalContext: `<gpt-with-taste-${route}-steer>\n${text}\n</gpt-with-taste-${route}-steer>`,
  }};
}

export function evaluateHook(raw: unknown, options: SteerOptions): Classification & {response: HookResponse} {
  const {prompts, dataDirectory = null, io} = options;
  const event = parseEvent(raw);
  const readsIdentity = event.hook_event_name === 'UserPromptSubmit' ||
    (event.hook_event_name === 'PostToolUse' && normalizeLocalTool(event.tool_name) !== null);
  const knownChild = readsIdentity ? childState(event, dataDirectory, io) : null;
  const result = classify(event, knownChild !== null);
  if (!result.route) return {...result, response: {continue: true}};
  if (result.route === 'sub' && dataDirectory) {
    const childId = event.agent_id || (knownChild ? event.session_id : null);
    if (['session_id', 'turn_id'].some((key) => typeof event[key] !== 'string' || !event[key]) || typeof childId !== 'string' || !childId) {
      fail('MISSING_METADATA', `${event.hook_event_name} requires string session_id, turn_id and a known child identity`);
    }
    const file = path.join(dataDirectory, 'steer-start', `${encodeURIComponent(childId)}.json`);
    if (event.hook_event_name === 'SubagentStart') {
      const response = routeOutput(result.route, event.hook_event_name, prompts, io);
      recordChild(file, {turnId: event.turn_id ?? '', initialPending: true}, io);
      return {...result, response};
    }
    // Suppress only an observed paired turn. A missing initial input must never
    // suppress a later turn, and consuming the pair must not erase child identity.
    const state = knownChild?.state;
    const duplicate = state !== undefined && state.initialPending !== false && state.turnId === event.turn_id;
    const response: HookResponse = duplicate ? {continue: true} : routeOutput(result.route, event.hook_event_name, prompts, io);
    recordChild(file, {turnId: state?.turnId ?? event.turn_id ?? '', initialPending: false}, io, knownChild?.previous ?? file);
    return {...result, reason: duplicate ? 'DEDUPLICATED' : result.reason, response};
  }
  return {...result, response: routeOutput(result.route, event.hook_event_name, prompts, io)};
}

export function handleHook(raw: unknown, options: SteerOptions): HookResponse {
  return evaluateHook(raw, options).response;
}

export function fallbackHook(route: unknown): never {
  if (typeof route !== 'string' || !FALLBACK_ROUTES.has(route)) fail('MISSING_METADATA', `Invalid --route fallback: ${typeof route === 'string' ? route : '(missing)'}`);
  fail('MISSING_METADATA', `The ${route} route requires event JSON to identify its consumer, turn and completed result`);
}

function isFallbackRoute(value: string): value is Route {
  return FALLBACK_ROUTES.has(value);
}

/** The short route named by a `--route <name>` argv pair, or null. */
export function fallbackRoute(argv: readonly string[]): Route | null {
  const index = argv.indexOf('--route');
  if (index < 0 || index + 1 >= argv.length || argv.length !== index + 2) return null;
  const candidate = argv[index + 1];
  if (candidate === undefined || !isFallbackRoute(candidate)) return null;
  // The CLI argument is the short route name (`user`, `sub`, `agent`); the
  // fallback event name lives in FALLBACK_ROUTES.
  return candidate;
}

/** The audit record for one decision; the shell owns where it is written. */
export function auditRecord(event: HookEvent | undefined, route: Route | null, fallback: boolean, reason: string, emitted: boolean): HookAuditRecord {
  return {event: event?.hook_event_name ?? null, sessionId: event?.session_id ?? null,
    turnId: event?.turn_id ?? null, agentId: event?.agent_id ?? null, agentType: event?.agent_type ?? null,
    tool: event?.tool_name ?? null, normalizedTool: normalizeLocalTool(event?.tool_name), toolUseId: event?.tool_use_id ?? null,
    route, fallback, reason, emitted, injected: emitted};
}
/**
 * The prompt text a steer decision injects, or `null` when it injects nothing.
 *
 * The response is shaped for the Codex hook envelope; a host that only needs the text
 * asks here rather than reading `hookSpecificOutput` itself.
 */
export function injectedText(response: HookResponse): string | null {
  const text = response.hookSpecificOutput?.additionalContext;
  return typeof text === 'string' && text.trim() !== '' ? text.trim() : null;
}
