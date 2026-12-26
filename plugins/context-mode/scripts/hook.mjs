import { spawnSync } from 'node:child_process';
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';

const event = JSON.parse(await text(process.stdin));
const name = event.tool_name?.replace(/^functions\./, '');
const native = ['exec_command', 'shell_command'].includes(name);
const shell = native || name === 'Bash';
const command = String(event.tool_input?.cmd ?? event.tool_input?.command ?? '').trim();
if (shell) {
  const peer = /^(?:&\s*)?(?:\$RtkPath|(?:["'](?:[^"']*[\\/])?(?:rtk|headroom)(?:\.exe)?["']|(?:\S*[\\/])?(?:rtk|headroom)(?:\.exe)?))(?=\s|$)/i;
  const setup = /^node(?:\.exe)?\s+.*[\\/](?:rtk|headroom|tokeneconomizer)[\\/].*[\\/](?:resolve|run)\.mjs["']?(?:\s|$)/i;
  const summary = /^git\s+(?:status|diff\s+--(?:stat|shortstat|name-only)|log\s+--oneline)(?:\s|$)/i;
  if (peer.test(command) || setup.test(command) || summary.test(command)) {
    console.log('{}');
    process.exit(0);
  }
}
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
  const routing = 'For authorized lookup use ctx_index by path then ctx_search. For one-shot command summaries use RTK; for raw repetitive payloads use Headroom; for environment facts consult TokenEconomizer first. To search compressed data pass only a retrieved original slice to ctx_index. Never stack reducers, bypass approvals or summarize exact evidence. Missing owner: use the native path.';
  output.additionalContext = [output.additionalContext, routing].filter(Boolean).join('\n');
  console.log(JSON.stringify(reply));
} else if (native && event.hook_event_name === 'PreToolUse') {
  const hint = /^(Get-Content|rg|Select-String)\s/i.test(command) && !/-(?:First|Last|TotalCount|Tail|MaxCount)\s/i.test(command)
    ? 'For further large authorized reads use ctx_index by path and ctx_search instead of returning the entire file.' : '';
  const additionalContext = JSON.parse(result.stdout?.trim() || '{}').hookSpecificOutput?.additionalContext || hint;
  if (additionalContext) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext } }));
} else {
  process.stdout.write(result.stdout || '');
  process.exitCode = result.status ?? 1;
}
