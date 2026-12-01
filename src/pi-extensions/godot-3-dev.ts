/**
 * Godot extension: the Pi counterpart of `godot3-guard.ts`.
 *
 * The rule is the largest piece of plugin logic in the repository, and it needs its own
 * plugin directory: it reads `scripts/` and the static checker from there. Pi gives the
 * extension the same tool events, so this file translates them into the shapes the rule
 * already understands, passes the plugin directory, and hands the answer back:
 *
 *  - `tool_call` on `bash`, `write` and `edit` — lexical and manifest pre-checks.
 *  - `tool_result` on `bash` — the Godot 3.x static checker, run after a shell write.
 *
 * `runGodotGuard` is the same function the Codex shell calls, so the verdicts cannot
 * drift between hosts.
 */
import {
  PI_TOOL_NAMES,
  codexToolInput,
  extensionRoots,
  mirrorPath,
  usefulContext,
  type PiExtensionApi,
  type PiExtensionContext,
  type PiToolCallEvent,
  type PiToolResultEvent,
} from './hook-runner.ts';
import { godotGuardOutcome, runGodotGuard, type GodotGuardOutcome } from '../../src/guards/godot3-guard.ts';
import type { HookEvent } from '../../src/types.ts';

/**
 * The plugin's own directory, which the rule reads `scripts/` and `references/` from.
 * It is the Pi package's copy of `plugins/godot-3-dev`, so the packaged checker runs.
 */
const PLUGIN_DIR = 'plugins/godot-3-dev';

/** The guard answers with a payload; this hands the extension the two facts it needs. */
function outcome(payload: Record<string, unknown>): GodotGuardOutcome {
  return godotGuardOutcome(payload);
}

export default function godotExtension(pi: PiExtensionApi): void {
  const roots = extensionRoots(import.meta.url);
  const pluginRoot = mirrorPath(roots, PLUGIN_DIR);

  const judge = async (
    hookEventName: 'PreToolUse' | 'PostToolUse',
    piToolName: string,
    input: Record<string, unknown>,
    cwd: string,
  ): Promise<Record<string, unknown>> => {
    const toolName = PI_TOOL_NAMES[piToolName] ?? piToolName;
    const event: HookEvent = {
      hook_event_name: hookEventName,
      tool_name: toolName,
      tool_input: codexToolInput(piToolName, input),
      cwd,
    };
    return await runGodotGuard(event, pluginRoot);
  };

  pi.on<PiToolCallEvent>('tool_call', (event, context: PiExtensionContext) => {
    const toolName = PI_TOOL_NAMES[event.toolName];
    if (toolName === undefined) return undefined;
    // The rule runs the static checker for a genesis write, which is slow; Pi awaits a
    // promise here, so the turn waits for the verdict the same way Codex does.
    return judge('PreToolUse', event.toolName, event.input, context.cwd).then((payload) => {
      const answer = outcome(payload);
      if (answer.block !== null) return { block: true, reason: answer.block };
      // The rule may answer with non-blocking notes instead of a denial.
      const notes = usefulContext(answer.context);
      if (notes !== null) {
        pi.sendMessage({ customType: 'azskills-godot-precheck', content: notes, display: false }, { deliverAs: 'nextTurn' });
      }
      return undefined;
    });
  });

  pi.on<PiToolResultEvent>('tool_result', (event, context: PiExtensionContext) => {
    // Only a shell write can hide Godot changes from the pre-check, so that is the case
    // the rule post-checks; Pi reports it as a `tool_result` on `bash`.
    if (event.toolName !== 'bash' || event.isError) return undefined;
    return judge('PostToolUse', 'bash', event.input, context.cwd).then((payload) => {
      const notes = usefulContext(outcome(payload).context);
      if (notes !== null) {
        pi.sendMessage({ customType: 'azskills-godot-postcheck', content: notes, display: false }, { deliverAs: 'nextTurn' });
      }
      return undefined;
    });
  });
}