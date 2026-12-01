/**
 * ScriptCat extension: the Pi counterpart of the scriptcat plugin's Codex hooks.
 *
 * `scriptcat-intent.ts` points the agent at the `sctl` or `scriptcat-userscript` skill;
 * `scriptcat-guard.ts` blocks destructive ScriptCat MCP calls that lack `confirm: true`,
 * page/debug/CDP calls without a pinned tab, and daemon manipulation from a turn. Both
 * rules live in `src/guards/`, so this file calls them directly instead of running the
 * hook scripts.
 */
import {
  PI_SHELL_TOOLS,
  PI_TOOL_NAMES,
  codexToolInput,
  extensionRoots,
  mirrorPath,
  usefulContext,
  type PiBeforeAgentStartEvent,
  type PiExtensionApi,
  type PiExtensionContext,
  type PiToolCallEvent,
} from './hook-runner.ts';
import { scriptcatIntentContext } from '../../src/guards/scriptcat-intent.ts';
import { guardScriptcatCall } from '../../src/guards/scriptcat-guard.ts';

/** The two skills the intent rule can point at, below the plugin's own directory. */
const SKILL_DIR = 'plugins/scriptcat-mod-dev/skills';

export default function scriptcatExtension(pi: PiExtensionApi): void {
  const roots = extensionRoots(import.meta.url);
  const skill = (name: string): string => mirrorPath(roots, `${SKILL_DIR}/${name}/SKILL.md`);

  pi.on<PiBeforeAgentStartEvent>('before_agent_start', (event, context: PiExtensionContext) => {
    if (event.messageType !== 'user' || typeof event.prompt !== 'string') return undefined;
    // The Codex shell trims before the rule sees the prompt, so the two hosts judge
    // the same text.
    const text = usefulContext(
      scriptcatIntentContext(event.prompt.trim(), {
        userscript: skill('scriptcat-userscript'),
        sctl: skill('sctl'),
      }),
    );
    if (text === null) return undefined;
    return { message: { customType: 'azskills-scriptcat-pointer', content: text, display: false } };
  });

  pi.on<PiToolCallEvent>('tool_call', (event, context: PiExtensionContext) => {
    // The rule itself decides whether the tool is a shell tool or a ScriptCat MCP tool;
    // forwarding every call keeps its `mcp__scriptcat__…` matching intact under Pi.
    if (!PI_SHELL_TOOLS.has(event.toolName) && !event.toolName.startsWith('mcp__')) return undefined;
    const decision = guardScriptcatCall({
      toolName: PI_TOOL_NAMES[event.toolName] ?? event.toolName,
      input: codexToolInput(event.toolName, event.input),
    });
    if (decision.kind !== 'deny' || decision.reason === undefined || decision.reason === '') return undefined;
    return { block: true, reason: decision.reason };
  });
}