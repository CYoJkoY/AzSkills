/**
 * Engineering extension: the Pi counterpart of the engineering plugin's Codex hooks.
 *
 * Codex wires three separate hooks for this plugin — `visual-intent.ts` on
 * `UserPromptSubmit`, the taste steer on session start and every prompt, and
 * `powershell-guard.ts` on `PreToolUse`. Pi gives an extension the same moments, and
 * every rule behind them lives in `src/guards/`, so this file calls those functions
 * directly instead of running the hook scripts:
 *
 *  - `before_agent_start` → `visualPointer` for each visual family, plus the taste
 *    steering recipe from `evaluateHook`.
 *  - `tool_call` → `guardShellCall` on shell tools.
 *
 * Because both hosts call the same function, a rule can only change in one place, and
 * the dual-host test asserts the two agree.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
import {
  isVisualPlugin,
  visualPointer,
  type VisualPlugin,
} from '../../src/guards/visual-intent.ts';
import { evaluateHook, injectedText, type SteerIo, type SteerOptions } from '../../src/guards/steer.ts';
import { guardShellCall } from '../../src/guards/powershell.ts';

/** The three visual families that ship their own visual-intent profile. */
const VISUAL_FAMILIES: readonly VisualPlugin[] = ['design', 'visual-assets', 'visual-production'].filter(isVisualPlugin);

/** The taste hook's own directory, which holds its prompt files. */
const TASTE_DIR = 'plugins/codex-plugin/taste';

/**
 * The host I/O the steer core needs: prompt text, child-turn state, and audit appends.
 * The Codex shell supplies the same port over the same files.
 */
const io: SteerIo = {
  stat(location) {
    return { directory: fs.statSync(location).isDirectory() };
  },
  readText(file) {
    return fs.readFileSync(file, 'utf8');
  },
  writeText(file, text) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  },
  removeFile(file) {
    fs.unlinkSync(file);
  },
};

export default function engineeringExtension(pi: PiExtensionApi): void {
  const roots = extensionRoots(import.meta.url);
  const tasteRoot = mirrorPath(roots, TASTE_DIR);
  // Pi has no `PLUGIN_DATA` of its own; the Codex shell falls back to the same
  // temporary directory, so child-turn dedup behaves the same under both hosts.
  const dataDirectory = process.env.PLUGIN_DATA ?? path.join(os.tmpdir(), 'azskills-pi-extensions');

  /**
   * Codex sends `UserPromptSubmit` before the prompt reaches the model, which is exactly
   * what `before_agent_start` is. Each rule may answer, so the answers are joined into a
   * single invisible message.
   */
  pi.on<PiBeforeAgentStartEvent>('before_agent_start', (event, context: PiExtensionContext) => {
    if (event.messageType !== 'user' || typeof event.prompt !== 'string') return undefined;
    const prompt = event.prompt;
    const blocks: string[] = [];
    for (const id of VISUAL_FAMILIES) {
      const text = usefulContext(visualPointer(id, prompt, roots.skillRoot));
      if (text !== null && !blocks.includes(text)) blocks.push(text);
    }
    const steer = steerContext(prompt, context, tasteRoot, dataDirectory);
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
   * The guard reads the command from `tool_input`, so the Pi input is translated into
   * that shape and nothing else.
   */
  pi.on<PiToolCallEvent>('tool_call', (event, context: PiExtensionContext) => {
    if (!PI_SHELL_TOOLS.has(event.toolName)) return undefined;
    const decision = guardShellCall({
      toolName: PI_TOOL_NAMES[event.toolName] ?? event.toolName,
      input: codexToolInput(event.toolName, event.input),
      platform: process.platform,
    });
    if (decision.kind !== 'deny' || decision.reason === undefined) return undefined;
    return { block: true, reason: decision.reason };
  });
}

/**
 * The taste steering recipe for this prompt.
 *
 * The core answers every prompt, sometimes with a wrapper and no prose; the caller only
 * wants the prose, which is why the empty answer collapses to `null` here. A route
 * failure is a missing recipe, never a blocked turn — the Codex shell reports it on
 * stderr and lets the turn continue.
 */
function steerContext(
  prompt: string,
  context: PiExtensionContext,
  tasteRoot: string,
  dataDirectory: string,
): string | null {
  const options: SteerOptions = { prompts: path.join(tasteRoot, 'prompts'), dataDirectory, io };
  const sessionId = context.sessionManager.getSessionId();
  try {
    const result = evaluateHook(
      {
        hook_event_name: 'UserPromptSubmit',
        prompt,
        session_id: sessionId,
        turn_id: `${sessionId}#prompt`,
      },
      options,
    );
    return injectedText(result.response);
  } catch {
    return null;
  }
}