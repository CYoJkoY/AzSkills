import { spawnSync } from 'node:child_process';
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';

const event = JSON.parse(await text(process.stdin));
const name = event.tool_name?.replace(/^functions\./, '');
const native = ['exec_command', 'shell_command'].includes(name);
if (native) {
  event.tool_name = 'Bash';
  event.tool_input = { command: event.tool_input?.cmd ?? event.tool_input?.command ?? '' };
} else if (name === 'apply_patch') event.tool_name = name;

const upstream = fileURLToPath(new URL('../upstream/hook.mjs', import.meta.url));
const result = spawnSync(process.execPath, [upstream, '--agent', 'codex'], {
  input: JSON.stringify(event), encoding: 'utf8', timeout: 4000, windowsHide: true,
});
if (result.stderr) process.stderr.write(result.stderr);
if (result.error) console.error(result.error.message);
if (event.hook_event_name === 'SessionStart') {
  const reply = JSON.parse(result.stdout?.trim() || '{}');
  const output = reply.hookSpecificOutput ??= { hookEventName: 'SessionStart' };
  const routing = 'For large authorized read-only work use Context Mode ctx_index by path then ctx_search, or ctx_execute/ctx_batch where permitted. Native shell output is not hidden. If available choose RTK for routine summaries, Headroom for repetitive raw JSON/logs, TokenEconomizer for environment facts. Never stack reducers or bypass approvals; preserve exact evidence.';
  output.additionalContext = [output.additionalContext, routing].filter(Boolean).join('\n');
  console.log(JSON.stringify(reply));
} else if (native && event.hook_event_name === 'PreToolUse') {
  const hint = /^(Get-Content|rg|Select-String)\s/i.test(event.tool_input.command.trim()) && !/-(?:First|Last|TotalCount|Tail|MaxCount)\s/i.test(event.tool_input.command)
    ? 'For further large authorized reads use ctx_index by path and ctx_search instead of returning the entire file.' : '';
  const additionalContext = JSON.parse(result.stdout?.trim() || '{}').hookSpecificOutput?.additionalContext || hint;
  if (additionalContext) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext } }));
} else {
  process.stdout.write(result.stdout || '');
  process.exitCode = result.status ?? 1;
}
