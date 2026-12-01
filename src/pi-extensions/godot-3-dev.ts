/**
 * Godot extension: the Pi counterpart of `godot3-guard.ts`.
 *
 * The guard is the largest piece of plugin logic in the repository, and it needs its
 * own plugin directory for `PLUGIN_ROOT` (it reads `scripts/` and the static checker),
 * so the extension only translates Pi's tool events into the shapes the guard already
 * understands and passes that directory through:
 *
 *  - `PreToolUse` on `Bash`, `Write` and `Edit` — lexical and manifest pre-checks.
 *  - `PostToolUse` on `Bash` — the Godot 3.x static checker, run after a shell write.
 */
import path from 'node:path';
import {
  additionalContext,
  blockReason,
  hookLocation,
  runHook,
  type PiExtensionApi,
  type PiExtensionContext,
  type PiToolCallEvent,
  type PiToolResultEvent,
} from './hook-runner.ts';

const GUARD_HOOK = 'plugins/godot-3-dev/codex-plugin/hooks/godot3-guard.ts';

/** The guard's own plugin directory, which it reads `scripts/` and `references/` from. */
const PLUGIN_DIR = 'plugins/godot-3-dev';

/** Pi tool name → the Codex tool name the guard switches on. */
const TOOL_NAMES: Readonly<Record<string, string>> = {
  bash: 'Bash',
  write: 'Write',
  edit: 'Edit',
};

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * Translate a Pi tool input into the Codex input shape the guard reads.
 *
 * Pi names the target `path` and keeps edits in an `edits` array; the guard looks for
 * `file_path` plus a `content`/`new_string` body. The new text is what the lexical rules
 * must inspect, so the edit replacements are joined into `new_string`.
 */
function translateInput(toolName: string, input: Record<string, unknown>): Record<string, unknown> {
  if (toolName === 'bash') return { command: text(input.command) };
  const filePath = text(input.file_path ?? input.path ?? input.filePath);
  if (toolName === 'write') return { file_path: filePath, content: text(input.content) };
  if (toolName === 'edit') {
    const edits = Array.isArray(input.edits) ? input.edits : [];
    const added = edits
      .map((entry) => (typeof entry === 'object' && entry !== null ? text((entry as Record<string, unknown>).newText) : ''))
      .join('\n');
    return { file_path: filePath, new_string: added };
  }
  return {};
}

export default function godotExtension(pi: PiExtensionApi): void {
  const location = hookLocation(import.meta.url);
  const pluginRoot = path.join(location.mirror, ...PLUGIN_DIR.split('/'));

  pi.on<PiToolCallEvent>('tool_call', (event, context: PiExtensionContext) => {
    const toolName = TOOL_NAMES[event.toolName];
    if (toolName === undefined) return undefined;
    const payload = runHook(
      location,
      GUARD_HOOK,
      { hook_event_name: 'PreToolUse', tool_name: toolName, tool_input: translateInput(event.toolName, event.input) },
      { cwd: context.cwd, pluginRoot, timeoutMs: 20_000 },
    );
    const reason = blockReason(payload);
    if (reason !== null) return { block: true, reason };
    // The guard may answer with non-blocking notes instead of a denial.
    const notes = additionalContext(payload);
    if (notes !== null) {
      pi.sendMessage({ customType: 'azskills-godot-precheck', content: notes, display: false }, { deliverAs: 'nextTurn' });
    }
    return undefined;
  });

  pi.on<PiToolResultEvent>('tool_result', (event, context: PiExtensionContext) => {
    // Only a shell write can hide Godot changes from the pre-check, so that is the case
    // the guard post-checks; Pi reports it as a `tool_result` on `bash`.
    if (event.toolName !== 'bash' || event.isError) return undefined;
    const notes = additionalContext(
      runHook(
        location,
        GUARD_HOOK,
        {
          hook_event_name: 'PostToolUse',
          tool_name: 'Bash',
          tool_input: translateInput('bash', event.input),
        },
        { cwd: context.cwd, pluginRoot, timeoutMs: 30_000 },
      ),
    );
    if (notes !== null) {
      pi.sendMessage({ customType: 'azskills-godot-postcheck', content: notes, display: false }, { deliverAs: 'nextTurn' });
    }
    return undefined;
  });
}
