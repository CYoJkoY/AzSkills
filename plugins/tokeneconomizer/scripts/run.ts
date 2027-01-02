import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { observe } from './observe.ts';

const [mode, ...args] = process.argv.slice(2);
if ((mode !== 'hook' || args.length !== 0) && mode !== 'status') {
  console.error('Usage: node scripts/run.ts hook|status');
  process.exit(2);
}
if (mode === 'status' && args.length) process.exit(2);

const hook = mode === 'hook';
const input = hook ? readFileSync(0) : undefined;
if (input && JSON.parse(input.toString()).hook_event_name === 'PostToolUse') {
  const disabled = /^(1|true|yes|on)$/i.test(process.env.TE_DISABLE ?? '');
  console.log(JSON.stringify(disabled ? {} : observe(JSON.parse(input.toString()))));
  process.exit(0);
}
const adapter = fileURLToPath(new URL('profile.py', import.meta.url));
const candidates = process.env.TE_PYTHON ? [process.env.TE_PYTHON] :
  process.platform === 'win32' ? ['python'] : ['python3', 'python'];

for (const python of candidates) {
  const result = spawnSync(python, ['-I', '-B', '-X', 'utf8', adapter, mode], {
    input, encoding: 'utf8', windowsHide: true, timeout: hook ? 2500 : 8000,
  });
  if (result.error && 'code' in result.error && result.error.code === 'ENOENT') continue;
  if (result.stderr) process.stderr.write(result.stderr);
  if (!result.error && result.status === 0) {
    if (!hook) process.stdout.write(result.stdout);
    else {
      try {
        const output = JSON.parse(result.stdout);
        const event = JSON.parse(input?.toString() ?? '{}').hook_event_name;
        const context = output.hookSpecificOutput;
        const allowed = event === 'SessionStart' && context?.hookEventName === event &&
          typeof context.additionalContext === 'string';
        console.log(JSON.stringify(allowed ? { hookSpecificOutput: {
          hookEventName: event, additionalContext: context.additionalContext,
        } } : {}));
      } catch {
        console.error('TokenEconomizer: invalid hook payload or output; ignored.');
        console.log('{}');
      }
    }
    process.exit(0);
  }
  console.error(`TokenEconomizer: Python entrypoint failed (${result.error && 'code' in result.error ? result.error.code : result.status}).`);
  if (hook) console.log('{}');
  process.exit(hook ? 0 : 1);
}

console.error('TokenEconomizer requires Python 3.10+ on PATH or an executable in TE_PYTHON.');
if (hook) console.log('{}');
process.exit(hook ? 0 : 1);
