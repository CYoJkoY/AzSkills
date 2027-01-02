import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { access, lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const version = '1.4.0';
const repo = 'rtk-ai/rtk';
const releases: Record<string, readonly [string, string]> = {
  'win32-x64': ['x86_64-pc-windows-msvc.zip', '21b784caca5ade58b7db59ef91cd57d6ba453fe16f4416d47351526b0f65ae37'],
  'darwin-x64': ['x86_64-apple-darwin.tar.gz', '30c5fb9f9a72008fc0b66788035157cce4d8ff27e8d48bc52ce135fdcc5a615e'],
  'darwin-arm64': ['aarch64-apple-darwin.tar.gz', 'a8914701b8b7406924b48f2427e819c79fc6e0a56c7f4ef871301cf4fe1b56cc'],
  'linux-x64': ['x86_64-unknown-linux-musl.tar.gz', '73a40ba6c7a1c4d2dc92f59976dfb043203e52d714d20efc906297a254a7a838'],
  'linux-arm64': ['aarch64-unknown-linux-musl.tar.gz', '0e36be83aaffe3e7d035547b5c7bd496c27c9b1d0956353ed47fcae39f9f3f08'],
};

const exists = async (filename: string) => {
  try {
    return await lstat(filename);
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return undefined;
    throw error;
  }
};

export async function resolveRtk({
  env = process.env, home = homedir(), platform = process.platform, arch = process.arch,
  run = spawnSync, assets = releases, report = console.error,
}: { env?: NodeJS.ProcessEnv; home?: string; platform?: NodeJS.Platform; arch?: string; run?: typeof spawnSync; assets?: Record<string, readonly [string, string]>; report?: (message: string) => void } = {}): Promise<string> {
  const windows = platform === 'win32';
  const executable = (name: string) => windows ? `${name}.exe` : name;
  const directories = (env.PATH ?? env.Path ?? '').split(path.delimiter).filter(path.isAbsolute);
  const find = async function* (name: string): AsyncGenerator<string> {
    for (const directory of directories) {
      const candidate = path.join(directory, executable(name));
      const accessible = await access(candidate, constants.X_OK).then(() => true, () => false);
      if (accessible) yield candidate;
    }
  };
  const invoke = (command: string, args: string[], timeout: number) => run(command, args, {
    env, encoding: 'utf8', windowsHide: true, timeout,
  });
  const probe = (binary: string): string | undefined => {
    const result = invoke(binary, ['--version'], 5_000);
    if (result.status !== 0) return undefined;
    return /^rtk\s+(\d+\.\d+\.\d+)(?:[-+]\S+)?\s*$/i.exec(result.stdout.trim())?.[1];
  };
  for await (const candidate of find('rtk')) {
    if (probe(candidate)) return candidate;
  }

  const target = `${platform}-${arch}`;
  const release = assets[target];
  if (!release) throw new Error(`No automatic RTK download is available for ${target}.`);
  const cacheBase = windows ? (env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')) :
    platform === 'darwin' ? path.join(home, 'Library', 'Caches') : (env.XDG_CACHE_HOME || path.join(home, '.cache'));
  if (!path.isAbsolute(cacheBase)) throw new Error('The RTK cache base must be an absolute path.');
  const cacheRoot = path.join(cacheBase, 'azskills', 'rtk');
  const destination = path.join(cacheRoot, `v${version}-${target}`);
  const binary = path.join(destination, executable('rtk'));
  const isReady = async () => (await exists(destination))?.isDirectory() &&
    (await exists(binary))?.isFile() && probe(binary) === version;
  if (await exists(destination)) {
    if (await isReady()) return binary;
    throw new Error(`RTK cache is unusable at ${destination}. Remove that version folder to retry.`);
  }

  const { value: gh } = await find('gh').next();
  if (!gh) throw new Error('The GitHub CLI (gh) is needed for the first download. Make gh available on PATH and run gh auth login.');
  const { value: tar } = await find('tar').next();
  if (!tar) throw new Error('tar is needed to extract the official RTK archive. Make tar available on PATH.');

  const checked = (command: string, args: string[], timeout: number, action: string) => {
    const result = invoke(command, args, timeout);
    if (result.status !== 0) {
      const reason = result.error?.message || result.stderr?.trim() || `exit ${result.status ?? result.signal}`;
      throw new Error(`${action} failed (${reason}).`);
    }
  };

  await mkdir(cacheRoot, { recursive: true });
  const cachePath = await realpath(cacheRoot);
  const stage = await mkdtemp(path.join(cachePath, 'install-'));
  if (path.dirname(stage) !== cachePath) throw new Error('RTK staging path is outside the user cache.');
  try {
    const [suffix, digest] = release;
    const archive = path.join(stage, `rtk-oss-${suffix}`);
    report(`RTK: downloading official v${version} (${target}) to the AzSkills user cache.`);
    checked(gh, ['release', 'download', `v${version}`, '--repo', repo, '--pattern', path.basename(archive), '--output', archive],
      120_000, 'RTK download');
    if (createHash('sha256').update(await readFile(archive)).digest('hex') !== digest) {
      throw new Error(`RTK archive checksum mismatch for ${path.basename(archive)}.`);
    }
    const extracted = path.join(stage, 'payload');
    await mkdir(extracted);
    checked(tar, ['-xf', archive, '-C', extracted], 30_000, 'RTK extraction');
    const stagedBinary = path.join(extracted, executable('rtk'));
    if (!(await exists(stagedBinary))?.isFile() || probe(stagedBinary) !== version) {
      throw new Error(`The extracted RTK executable could not report version ${version}.`);
    }
    try {
      await rename(extracted, path.join(cachePath, path.basename(destination)));
    } catch (error) {
      if (!(await isReady())) throw error;
    }
    report(`RTK: v${version} is available at ${binary}.`);
    return binary;
  } finally {
    await rm(stage, { recursive: true, force: true, maxRetries: 3 });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const requests = new Map([
      ['status', ['git', 'status', '--short']],
      ['changes', ['git', 'diff', '--stat']],
      ['history', ['git', 'log', '--oneline', '-10']],
    ]);
    const request = process.argv[2];
    const extra = process.argv.slice(3);
    const original = extra.length === 2 && extra[0] === '--original' && extra[1] && path.isAbsolute(extra[1]) ? extra[1] : undefined;
    if ((extra.length && !original) || (request !== undefined && !requests.has(request))) {
      throw new Error('Expected no argument or one of status, changes, history, optionally --original <new-absolute-path>.');
    }
    const binary = await resolveRtk();
    if (request === undefined) console.log(binary);
    else if (original) {
      const result = spawnSync('git', requests.get(request)!.slice(1), { windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
      if (result.error) throw result.error;
      if (result.status !== 0) {
        process.stdout.write(result.stdout);
        process.stderr.write(result.stderr);
        process.exitCode = result.status ?? 1;
      } else {
        await writeFile(original, result.stdout, { flag: 'wx', mode: 0o600 });
        const filtered = spawnSync(binary, ['pipe', '--filter', `git-${request === 'history' ? 'log' : request === 'changes' ? 'diff' : 'status'}`], {
          input: result.stdout, windowsHide: true, maxBuffer: 8 * 1024 * 1024,
        });
        const preview = !filtered.error && filtered.status === 0 && filtered.stdout.length ? filtered.stdout : result.stdout;
        console.log(JSON.stringify({ original, sha256: createHash('sha256').update(result.stdout).digest('hex'), bytes: result.stdout.length, preview_only: true }));
        process.stdout.write(preview.subarray(0, 4096));
        process.stderr.write(result.stderr);
      }
    } else {
      const result = spawnSync(binary, requests.get(request)!, { stdio: 'inherit', windowsHide: true });
      if (result.error) throw result.error;
      process.exitCode = result.status ?? 1;
    }
  } catch (error) {
    console.error(`RTK setup: ${error instanceof Error ? error.message : String(error)} Use the native command for now. Official releases: https://github.com/${repo}/releases`);
    process.exitCode = 1;
  }
}
