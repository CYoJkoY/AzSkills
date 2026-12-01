/**
 * Engineering extension: the Pi counterpart of the engineering plugin's Codex hooks.
 *
 * Codex wires three separate hooks for this plugin — `visual-intent.ts` on
 * `UserPromptSubmit`, the taste steer on session start and every prompt, and
 * `powershell-guard.ts` on `PreToolUse`. Pi gives an extension the same events, so the
 * extension just forwards them to those scripts and hands the answer back:
 *
 *  - `before_agent_start` (user prompt) → the visual pointer for each visual family,
 *    plus the taste steering recipe.
 *  - `tool_call` → the PowerShell 7 guard on shell tools.
 */
import {
  additionalContext,
  blockReason,
  hookLocation,
  runHook,
  type PiBeforeAgentStartEvent,
  type PiExtensionApi,
  type PiExtensionContext,
  type PiToolCallEvent,
} from './hook-runner.ts';

/** The three visual families that ship their own `visual-intent.ts` profile. */
const VISUAL_FAMILIES = ['design', 'visual-assets', 'visual-production'] as const;

/** Pi exposes shell work as `bash` and `powershell`; the guard inspects both. */
const SHELL_TOOLS = new Set(['bash', 'powershell']);

const VISUAL_HOOK = 'plugins/codex-plugin/hooks/visual-intent.ts';
const STEER_HOOK = 'plugins/codex-plugin/taste/hooks/steer.ts';
const POWERSHELL_HOOK = 'plugins/codex-plugin/hooks/powershell-guard.ts';

export default function engineeringExtension(pi: PiExtensionApi): void {
  const location = hookLocation(import.meta.url);

  /**
   * Codex sends `UserPromptSubmit` before the prompt reaches the model, which is exactly
   * what `before_agent_start` is. The hook answers may each carry context, so they are
   * joined into a single invisible message.
   */
  pi.on<PiBeforeAgentStartEvent>('before_agent_start', (event, context: PiExtensionContext) => {
    if (event.messageType !== 'user' || typeof event.prompt !== 'string') return undefined;
    const prompt = event.prompt;
    const blocks: string[] = [];
    for (const id of VISUAL_FAMILIES) {
      const text = additionalContext(
        runHook(location, VISUAL_HOOK, { hook_event_name: 'UserPromptSubmit', prompt }, { args: [id], cwd: context.cwd }),
      );
      if (text !== null && !blocks.includes(text)) blocks.push(text);
    }
    const steer = additionalContext(
      runHook(
        location,
        STEER_HOOK,
        {
          hook_event_name: 'UserPromptSubmit',
          prompt,
          session_id: context.sessionManager.getSessionId(),
          turn_id: `${context.sessionManager.getSessionId()}#prompt`,
        },
        { cwd: context.cwd },
      ),
    );
    if (steer !== null) blocks.push(steer);
    if (blocks.length === 0) return undefined;
    return {
      message: {
        customType: 'azskills-engineering-steer',
        content: blocks.join('\n\n'),
        display: false,
      },
    };
  });

  /**
   * `PreToolUse` denies the call; Pi blocks it and reports the same reason to the model.
   * The guard reads the command from `tool_input`, so the Pi input is passed as-is.
   */
  pi.on<PiToolCallEvent>('tool_call', (event, context: PiExtensionContext) => {
    if (!SHELL_TOOLS.has(event.toolName)) return undefined;
    const reason = blockReason(
      runHook(
        location,
        POWERSHELL_HOOK,
        { hook_event_name: 'PreToolUse', tool_name: event.toolName, tool_input: event.input },
        { cwd: context.cwd },
      ),
    );
    if (reason === null) return undefined;
    return { block: true, reason };
  });
}
