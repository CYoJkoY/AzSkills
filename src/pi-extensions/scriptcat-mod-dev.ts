/**
 * ScriptCat extension: the Pi counterpart of the scriptcat plugin's Codex hooks.
 *
 * `scriptcat-intent.ts` points the agent at the `sctl` or `scriptcat-userscript` skill;
 * `scriptcat-guard.ts` blocks destructive ScriptCat MCP calls that lack `confirm: true`,
 * page/debug/CDP calls without a pinned tab, and daemon manipulation from a turn.
 * Pi delivers both events, so the extension forwards them unchanged.
 */
import path from 'node:path';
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

const INTENT_HOOK = 'plugins/scriptcat-mod-dev/codex-plugin/hooks/scriptcat-intent.ts';
const GUARD_HOOK = 'plugins/scriptcat-mod-dev/codex-plugin/hooks/scriptcat-guard.ts';

/** The intent hook names `skills/sctl/SKILL.md` below its own plugin directory. */
const PLUGIN_DIR = 'plugins/scriptcat-mod-dev';

/** Shell tools the guard inspects for daemon commands, plus ScriptCat MCP tools. */
const SHELL_TOOLS = new Set(['bash', 'powershell']);

export default function scriptcatExtension(pi: PiExtensionApi): void {
  const location = hookLocation(import.meta.url);
  const pluginRoot = path.join(location.mirror, ...PLUGIN_DIR.split('/'));

  pi.on<PiBeforeAgentStartEvent>('before_agent_start', (event, context: PiExtensionContext) => {
    if (event.messageType !== 'user' || typeof event.prompt !== 'string') return undefined;
    const text = additionalContext(
      runHook(
        location,
        INTENT_HOOK,
        { hook_event_name: 'UserPromptSubmit', prompt: event.prompt },
        { cwd: context.cwd, pluginRoot },
      ),
    );
    if (text === null) return undefined;
    return { message: { customType: 'azskills-scriptcat-pointer', content: text, display: false } };
  });

  pi.on<PiToolCallEvent>('tool_call', (event, context: PiExtensionContext) => {
    // The guard itself decides whether the tool is a shell tool or a ScriptCat MCP tool;
    // forwarding every call keeps its `mcp__scriptcat__…` matching intact under Pi.
    if (!SHELL_TOOLS.has(event.toolName) && !event.toolName.startsWith('mcp__')) return undefined;
    const reason = blockReason(
      runHook(
        location,
        GUARD_HOOK,
        { hook_event_name: 'PreToolUse', tool_name: event.toolName, tool_input: event.input },
        { cwd: context.cwd },
      ),
    );
    if (reason === null) return undefined;
    return { block: true, reason };
  });
}
