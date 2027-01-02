import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const assets: Record<string, readonly [string, string]> = {
  'win32-x64': ['x86_64-pc-windows-msvc.zip', '4599e5fcab7f4eb1c1524c2ead0a95f825971b5d32015cdc22477193b4b7e27f'],
  'win32-arm64': ['aarch64-pc-windows-msvc.zip', '8499027486706f43a068b484e8ff22cc2eafe84d9207da46de848832544ff404'],
  'darwin-x64': ['x86_64-apple-darwin.tar.gz', '07fdb9ee2c47f75a690aa112499a47795d16f4d4c6003e1fb039d129a7f75f45'],
  'darwin-arm64': ['aarch64-apple-darwin.tar.gz', '9f29a3f22aff771cb5695eb5e3f77e359177e6d09ea0278b0aa3928ec6b63fb1'],
  'linux-x64': ['x86_64-unknown-linux-gnu.tar.gz', '5ef099434875a9c9178db4c6d058b829f9b0619aaf9258ee38dec848acc216b9'],
  'linux-arm64': ['aarch64-unknown-linux-gnu.tar.gz', '8c02faed8eca1fba99194a9ee56c4795ff78d894bb28559cc2898257d7a88fef'],
};
export const version = '0.46.0';
export const runtimeArgs = ['run', '--isolated', '--no-project', '--with', `headroom-ai[mcp]==${version}`, '--with', 'mcp==2.4.1', '--python', '3.12', '--', 'python', '-I', fileURLToPath(new URL('./server.py', import.meta.url))];
const exists = async (filename: string) => access(filename).then(() => true, () => false);

export async function resolveUv({ env = process.env, run = spawnSync, platform = process.platform,
  arch = process.arch, home = homedir() }: { env?: NodeJS.ProcessEnv; run?: typeof spawnSync; platform?: NodeJS.Platform; arch?: string; home?: string } = {}): Promise<string> {
  const binaryName = platform === 'win32' ? 'uv.exe' : 'uv';
  const probe = (binary: string) => {
    const result = run(binary, ['--version'], { env, encoding: 'utf8', windowsHide: true, timeout: 5000 });
    return result.status === 0 && /^uv \d+\.\d+\.\d+/.test(result.stdout.trim());
  };
  for (const directory of (env.PATH ?? env.Path ?? '').split(path.delimiter).filter(path.isAbsolute)) {
    const binary = path.join(directory, binaryName);
    if (await exists(binary) && probe(binary)) return binary;
  }
  const base = env.AZSKILLS_HEADROOM_HOME || (platform === 'win32'
    ? path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'azskills', 'headroom')
    : path.join(env.XDG_CACHE_HOME || path.join(home, '.cache'), 'azskills', 'headroom'));
  if (!path.isAbsolute(base)) throw new Error('AZSKILLS_HEADROOM_HOME must be absolute.');
  const target = assets[`${platform}-${arch}`];
  if (!target) throw new Error(`Automatic Headroom setup is unavailable for ${platform}-${arch}. Install uv and retry.`);
  const directory = path.join(base, `uv-0.14.0-${platform}-${arch}`);
  const nested = target[0].endsWith('.zip') ? directory : path.join(directory, `uv-${target[0].replace('.tar.gz', '')}`);
  const binary = path.join(nested, binaryName);
  if (await exists(binary) && probe(binary)) return binary;
  const checked = (command: string, args: string[]) => {
    const result = run(command, args, { env, encoding: 'utf8', windowsHide: true, timeout: 180000 });
    if (result.status !== 0) throw new Error(`${command}: ${result.error?.message || result.stderr || 'setup failed'}`);
  };
  checked('gh', ['auth', 'status']);
  await mkdir(directory, { recursive: true });
  const archive = path.join(directory, `uv-${target[0]}`);
  console.error('Headroom: preparing verified uv runtime in the user cache.');
  if (!(await exists(archive))) checked('gh', ['release', 'download', '0.14.0', '--repo', 'astral-sh/uv', '--pattern', path.basename(archive), '--output', archive]);
  if (createHash('sha256').update(await readFile(archive)).digest('hex') !== target[1]) {
    throw new Error(`UV checksum mismatch: ${archive}. Remove this exact archive and retry.`);
  }
  checked('tar', ['-xf', archive, '-C', directory]);
  if (!probe(binary)) throw new Error(`UV runtime is unusable: ${binary}`);
  return binary;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const uv = await resolveUv();
    const args = process.argv.slice(2);
    const child = spawn(uv, [...runtimeArgs, ...args], {
      stdio: 'inherit', windowsHide: true,
    });
    for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => child.kill(signal));
    child.on('error', (error) => { console.error(error.message); process.exitCode = 1; });
    child.on('exit', (code) => { process.exitCode = code ?? 1; });
  } catch (error) {
    console.error(`Headroom setup failed: ${error instanceof Error ? error.message : String(error)}. Ensure gh is authenticated for an uncached uv download; retry after restoring network access.`);
    process.exitCode = 1;
  }
}
