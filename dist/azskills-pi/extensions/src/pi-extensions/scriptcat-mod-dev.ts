/**
 * ScriptCat extension: the Pi counterpart of the scriptcat plugin's Codex hook.
 *
 * `scriptcat-intent.ts` points the agent at the `scriptcat-userscript` skill. The
 * rule lives in `src/guards/`, so this file calls it directly instead of running
 * the hook script.
 */
import {
  extensionRoots,
  mirrorPath,
  usefulContext,
  type PiBeforeAgentStartEvent,
  type PiExtensionApi,
} from './hook-runner.ts';
import { scriptcatIntentContext } from '../../src/guards/scriptcat-intent.ts';

/** The skill the intent rule can point at, below the plugin's own directory. */
const SKILL_DIR = 'plugins/scriptcat-mod-dev/skills';

export default function scriptcatExtension(pi: PiExtensionApi): void {
  const roots = extensionRoots(import.meta.url);
  const skill = (name: string): string => mirrorPath(roots, `${SKILL_DIR}/${name}/SKILL.md`);

  pi.on<PiBeforeAgentStartEvent>('before_agent_start', (event) => {
    if (event.messageType !== 'user' || typeof event.prompt !== 'string') return undefined;
    // The Codex shell trims before the rule sees the prompt, so the two hosts judge
    // the same text.
    const text = usefulContext(
      scriptcatIntentContext(event.prompt.trim(), {
        userscript: skill('scriptcat-userscript'),
      }),
    );
    if (text === null) return undefined;
    return { message: { customType: 'azskills-scriptcat-pointer', content: text, display: false } };
  });
}
