/**
 * Delivery extension: the Pi counterpart of the delivery-loop plugin's Codex hooks.
 *
 * The delivery loop is a ledger and a set of guard rails around a long delivery. Codex
 * wires four hooks for it; Pi's lifecycle covers the same four moments, so the extension
 * forwards each one and hands the answer back:
 *
 *  - `session_start` → `delivery-session.ts`: the compass briefing and drift checks.
 *  - `before_agent_start` → `delivery-prompt.ts`: records the request, injects the
 *    output-hygiene rule.
 *  - `tool_call` → `delivery-guard.ts`: the ledger guard, auto-approvals and the loop
 *    breaker on shell and subagent calls.
 *  - `agent_before_settle` → `delivery-stop.ts`: restarts a dead or looping turn instead
 *    of letting it settle silently.
 *
 * Pi reports the stop decision at `agent_before_settle`, which accepts entries plus
 * `continue: true`; that is the same "hand the prompt back to this session" that Codex
 * expresses with `{decision: "block", reason}`.
 */
import {
  additionalContext,
  blockReason,
  decisionReason,
  hookLocation,
  lastAssistantText,
  runHook,
  type PiBeforeAgentStartEvent,
  type PiBoundaryEvent,
  type PiExtensionApi,
  type PiExtensionContext,
  type PiToolCallEvent,
} from './hook-runner.ts';

const SESSION_HOOK = 'plugins/codex-plugin/hooks/delivery-session.ts';
const PROMPT_HOOK = 'plugins/codex-plugin/hooks/delivery-prompt.ts';
const GUARD_HOOK = 'plugins/codex-plugin/hooks/delivery-guard.ts';
const STOP_HOOK = 'plugins/codex-plugin/hooks/delivery-stop.ts';

/** Matches `MAX_RESTARTS_PER_TURN` in `delivery-stop.ts`. */
const MAX_RESTARTS_PER_TURN = 2;

/** Pi names its shell tool `bash`; the guard switches on the Codex name. */
const SHELL_TOOL = 'Bash';

export default function deliveryExtension(pi: PiExtensionApi): void {
  const location = hookLocation(import.meta.url);

  /** Pi has no turn id, so each session gets a monotonic counter of its own. */
  const turns = new Map<string, number>();
  const restarts = new Map<string, number>();

  const turnId = (sessionId: string): string => `${sessionId}#${turns.get(sessionId) ?? 0}`;

  pi.on<{ readonly reason: string }>('session_start', (event, context: PiExtensionContext) => {
    const brief = additionalContext(
      runHook(location, SESSION_HOOK, { hook_event_name: 'SessionStart', session_id: context.sessionManager.getSessionId() }, { cwd: context.cwd }),
    );
    if (brief === null) return undefined;
    // `nextTurn` keeps the briefing in context without waking an idle session.
    pi.sendMessage({ customType: 'azskills-delivery-briefing', content: brief, display: false }, { deliverAs: 'nextTurn' });
    return undefined;
  });

  pi.on<PiBeforeAgentStartEvent>('before_agent_start', (event, context: PiExtensionContext) => {
    if (event.messageType !== 'user' || typeof event.prompt !== 'string') return undefined;
    const sessionId = context.sessionManager.getSessionId();
    turns.set(sessionId, (turns.get(sessionId) ?? 0) + 1);
    restarts.set(sessionId, 0);
    const rule = additionalContext(
      runHook(
        location,
        PROMPT_HOOK,
        { hook_event_name: 'UserPromptSubmit', session_id: sessionId, turn_id: turnId(sessionId), prompt: event.prompt },
        { cwd: context.cwd },
      ),
    );
    if (rule === null) return undefined;
    return { message: { customType: 'azskills-delivery-hygiene', content: rule, display: false } };
  });

  pi.on<PiToolCallEvent>('tool_call', (event, context: PiExtensionContext) => {
    const sessionId = context.sessionManager.getSessionId();
    const toolName = event.toolName === 'bash' || event.toolName === 'powershell' ? SHELL_TOOL : event.toolName;
    const payload = runHook(
      location,
      GUARD_HOOK,
      {
        hook_event_name: 'PreToolUse',
        session_id: sessionId,
        turn_id: turnId(sessionId),
        tool_name: toolName,
        tool_input: event.input,
      },
      { cwd: context.cwd },
    );
    const reason = blockReason(payload) ?? decisionReason(payload);
    if (reason === null) return undefined;
    return { block: true, reason };
  });

  pi.on<PiBoundaryEvent>('agent_before_settle', (event, context: PiExtensionContext) => {
    if (event.outcome !== 'completed') return undefined;
    const sessionId = context.sessionManager.getSessionId();
    const used = restarts.get(sessionId) ?? 0;
    if (used >= MAX_RESTARTS_PER_TURN) return undefined;
    const reason = decisionReason(
      runHook(
        location,
        STOP_HOOK,
        {
          hook_event_name: 'Stop',
          session_id: sessionId,
          turn_id: turnId(sessionId),
          // Pi tracks its own continuation, so the guard's re-entry flag is derived here.
          stop_hook_active: event.continue === true,
          last_assistant_message: lastAssistantText(event.context.messages),
          transcript_path: null,
        },
        { cwd: context.cwd },
      ),
    );
    if (reason === null) return undefined;
    restarts.set(sessionId, used + 1);
    return {
      entries: [{ type: 'custom_message', customType: 'azskills-delivery-continuation', content: reason, display: false }],
      continue: true,
    };
  });
}
