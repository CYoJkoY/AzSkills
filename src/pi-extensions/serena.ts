/**
 * Serena extension: the Pi counterpart of `serena-intent.ts`.
 *
 * The rule recognizes semantic code-intelligence requests (symbols, references, call
 * chains, cross-file impact) and points the agent at `skills/serena/SKILL.md`. Pi's
 * `before_agent_start` is the same point in the run as Codex's `UserPromptSubmit`, and
 * `serenaIntentContext` is the same function the Codex shell calls.
 */
import {
  extensionRoots,
  mirrorPath,
  usefulContext,
  type PiBeforeAgentStartEvent,
  type PiExtensionApi,
  type PiExtensionContext,
} from './hook-runner.ts';
import { serenaIntentContext } from '../../src/guards/serena-intent.ts';

/** The rule names `skills/serena/SKILL.md` below the plugin's own directory. */
const SKILL = 'plugins/serena/skills/serena/SKILL.md';

export default function serenaExtension(pi: PiExtensionApi): void {
  const roots = extensionRoots(import.meta.url);
  const skill = mirrorPath(roots, SKILL);

  pi.on<PiBeforeAgentStartEvent>('before_agent_start', (event, context: PiExtensionContext) => {
    if (event.messageType !== 'user' || typeof event.prompt !== 'string') return undefined;
    // The Codex shell trims before the rule sees the prompt, so the two hosts judge
    // the same text.
    const text = usefulContext(serenaIntentContext(event.prompt.trim(), skill));
    if (text === null) return undefined;
    return { message: { customType: 'azskills-serena-pointer', content: text, display: false } };
  });
}