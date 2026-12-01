/**
 * Serena extension: the Pi counterpart of `serena-intent.ts`.
 *
 * The hook recognizes semantic code-intelligence requests (symbols, references, call
 * chains, cross-file impact) and points the agent at `skills/serena/SKILL.md`. Pi's
 * `before_agent_start` is the same point in the run as Codex's `UserPromptSubmit`.
 */
import {
  additionalContext,
  hookLocation,
  runHook,
  type PiBeforeAgentStartEvent,
  type PiExtensionApi,
  type PiExtensionContext,
} from './hook-runner.ts';
import path from 'node:path';

const SERENA_HOOK = 'plugins/serena/codex-plugin/hooks/serena-intent.ts';

/** The hook names `skills/serena/SKILL.md` below its own plugin directory. */
const PLUGIN_DIR = 'plugins/serena';

export default function serenaExtension(pi: PiExtensionApi): void {
  const location = hookLocation(import.meta.url);
  const pluginRoot = path.join(location.mirror, ...PLUGIN_DIR.split('/'));

  pi.on<PiBeforeAgentStartEvent>('before_agent_start', (event, context: PiExtensionContext) => {
    if (event.messageType !== 'user' || typeof event.prompt !== 'string') return undefined;
    const text = additionalContext(
      runHook(
        location,
        SERENA_HOOK,
        { hook_event_name: 'UserPromptSubmit', prompt: event.prompt },
        { cwd: context.cwd, pluginRoot },
      ),
    );
    if (text === null) return undefined;
    return { message: { customType: 'azskills-serena-pointer', content: text, display: false } };
  });
}
