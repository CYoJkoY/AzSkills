/*
 * End-to-end check against the real `pi` CLI, in a throwaway agent directory.
 *
 * The point is to stop trusting the package by inspection: `pi` itself decides
 * whether the manifest is well formed, whether the extensions load, and whether
 * removing the package puts the settings back. Every command runs with
 * `--agent-dir <temp>`, so the check never reads or writes `~/.pi`.
 *
 * A model turn needs provider credentials. When none are configured the script
 * still installs, lists, loads and removes the package, records that the model
 * step could not run, and says so — it never reports success it did not observe.
 *
 * Usage: node tools/verify-pi-integration.ts [--keep]
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { packagePi } from '../src/package-pi.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packagePath = path.join(root, 'dist', 'azskills-pi');
const keep = process.argv.includes('--keep');
const scratch = await mkdtemp(path.join(tmpdir(), 'azskills-pi-e2e-'));
const agentDir = path.join(scratch, 'agent');

interface Step {
  readonly what: string;
  readonly argv: readonly string[];
  readonly expect: 'success' | 'model-unavailable' | 'any';
}

const log: string[] = [];
let failures = 0;
let modelUnavailable = false;

function run(step: Step, dir: string = agentDir): { ok: boolean; status: number; output: string } {
  const result = spawnSync('pi', [...step.argv], {
    cwd: root,
    encoding: 'utf8',
    timeout: 300_000,
    // The isolated directory is the only configuration this run may touch.
    env: { ...process.env, PI_CODING_AGENT_DIR: dir },
    shell: false,
  });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
  const status = result.status ?? (result.error === undefined ? 1 : 1);
  log.push(`$ pi ${step.argv.join(' ')}\n  exit ${status}\n  ${output.split('\n').join('\n  ')}`);

  // Loading an extension is what this step observes. A model that cannot be reached
  // is a different failure: the package is fine, the machine has no credentials.
  const modelStep = /no model|model.*not|api key|authenticat|auth|provider/i.test(output);
  const loaded = !/failed to load|error loading|extension.*(error|failed)/i.test(output);
  const ok =
    step.expect === 'any'
      ? true
      : step.expect === 'success'
        ? status === 0
        : status === 0 || (modelStep && loaded);
  if (!ok) {
    failures += 1;
    console.log(`FAIL ${step.what} (exit ${status})\n${output}`);
  } else {
    console.log(`ok   ${step.what}${status === 0 ? '' : ' (model step skipped: no credentials)'}`);
    if (step.expect === 'model-unavailable' && status !== 0) {
      modelUnavailable = true;
    }
  }
  return { ok, status, output };
}

/**
 * Locate the installed Pi package so the probe can reuse Pi's own loader. A model
 * turn tells us nothing here: the loader is what decides which resources exist.
 */
function resolvePiPackageRoot(): string | null {
  const isPiRoot = (candidate: string): boolean =>
    existsSync(path.join(candidate, 'dist', 'core', 'resource-loader.js'));
  const explicit = process.env.PI_PACKAGE_ROOT?.trim();
  if (explicit !== undefined && explicit !== '' && isPiRoot(explicit)) return explicit;
  const found =
    process.platform === 'win32'
      ? spawnSync('where', ['pi'], { encoding: 'utf8' })
      : spawnSync('which', ['pi'], { encoding: 'utf8' });
  const executable = (found.stdout ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)[0];
  if (executable !== undefined) {
    const binDir = path.dirname(executable);
    const shim = path.join(binDir, 'pi.bunx');
    if (existsSync(shim)) {
      const match = /(install[\\/]global[\\/]node_modules[\\/]@earendil-works[\\/]pi-coding-agent)/i.exec(
        readFileSync(shim, 'utf16le'),
      );
      const candidate = match?.[1] === undefined ? undefined : path.resolve(binDir, '..', match[1]);
      if (candidate !== undefined && isPiRoot(candidate)) return candidate;
    }
  }
  if (process.env.BUN_INSTALL !== undefined) {
    const candidate = path.join(
      process.env.BUN_INSTALL,
      'install',
      'global',
      'node_modules',
      '@earendil-works',
      'pi-coding-agent',
    );
    if (isPiRoot(candidate)) return candidate;
  }
  const npmRoot = spawnSync('npm', ['root', '-g'], { encoding: 'utf8' });
  if (npmRoot.status === 0) {
    const candidate = path.join((npmRoot.stdout ?? '').trim(), '@earendil-works', 'pi-coding-agent');
    if (isPiRoot(candidate)) return candidate;
  }
  return null;
}

interface Discovery {
  readonly skills: readonly unknown[];
  readonly prompts: readonly unknown[];
  readonly extensions: readonly unknown[];
  readonly errors: readonly unknown[];
}

/**
 * Ask Pi's own DefaultResourceLoader what an installed agent directory exposes.
 * This is the discovery Pi runs at startup, so the counts are observed, not guessed.
 */
async function probeDiscovery(piRoot: string, cwd: string, dir: string): Promise<Discovery | null> {
  try {
    const loaderModule = await import(pathToFileURL(path.join(piRoot, 'dist', 'core', 'resource-loader.js')).href);
    const settingsModule = await import(
      pathToFileURL(path.join(piRoot, 'dist', 'core', 'settings-manager.js')).href
    );
    const settingsManager = settingsModule.SettingsManager.create(cwd, dir);
    const loader = new loaderModule.DefaultResourceLoader({ cwd, agentDir: dir, settingsManager });
    await loader.reload({ resolveProjectTrust: async () => true });
    const extension = loader.getExtensions();
    return {
      skills: loader.getSkills().skills,
      prompts: loader.getPrompts().prompts,
      extensions: extension.extensions,
      errors: extension.errors,
    };
  } catch (error) {
    console.log('NOTE discovery probe could not run: ' + String(error));
    return null;
  }
}

try {
  console.log(`Isolated agent directory: ${agentDir}`);
  console.log(`Package under test: ${packagePath}\n`);

  // Build before installing: `dist/` is ignored, so whatever is on disk may predate
  // the sources. Verifying a stale tree would report a package nobody ships.
  const built = await packagePi(root, packagePath);
  console.log(`ok   built ${built.skills.length} skills, ${built.prompts.length} prompt templates, ${built.extensions.length} extensions\n`);

  // Nothing outside the throwaway directory may exist yet: that is the baseline.
  await mkdir(agentDir, { recursive: true });
  await writeFile(path.join(agentDir, 'settings.json'), '{}\n');
  const settingsFile = path.join(agentDir, 'settings.json');
  const before = JSON.parse(await readFile(settingsFile, 'utf8')) as Record<string, unknown>;

  run({ what: 'pi install ./dist/azskills-pi', argv: ['install', packagePath, '--agent-dir', agentDir], expect: 'success' });

  const listed = run({ what: 'pi list', argv: ['list', '--agent-dir', agentDir], expect: 'success' });
  if (!/azskills-pi|azskills/i.test(listed.output)) {
    failures += 1;
    console.log('FAIL pi list did not report the installed package');
  }

  const settings = JSON.parse(await readFile(settingsFile, 'utf8')) as {
    extensions?: unknown[];
    packages?: unknown[];
  };
  if (JSON.stringify(settings) === JSON.stringify(before)) {
    failures += 1;
    console.log('FAIL pi install did not record the package in the isolated settings');
  }

  // `--print` loads every installed extension before it looks for a model, so this
  // step proves the package loads. Progress on the task is the last thing asserted.
  //
  // `PI_E2E_API_KEY` turns the same step into a real model turn: the run must then
  // exit 0, and the transcript below is the record a reader checks. Nothing about the
  // model's answer is asserted here, because the point is that the package loads and
  // the guard answers, not that a particular sentence comes back.
  const apiKey = process.env.PI_E2E_API_KEY?.trim();
  run({
    what: apiKey === undefined ? 'pi --print (extension load)' : 'pi --print (model turn)',
    argv: [
      '--print',
      '--no-mcp',
      '--agent-dir',
      agentDir,
      ...(apiKey === undefined ? [] : ['--api-key', apiKey]),
      'Reply with the single word ready.',
    ],
    expect: apiKey === undefined ? 'model-unavailable' : 'success',
  });

  run({ what: 'pi remove ./dist/azskills-pi', argv: ['remove', packagePath, '--agent-dir', agentDir], expect: 'success' });

  // `pi` keeps an empty package list behind after a removal, so compare what the
  // settings mean rather than how they are spelled: no package may remain.
  const meaningful = (value: Record<string, unknown>): string =>
    JSON.stringify(
      Object.fromEntries(Object.entries(value).filter(([, item]) => !Array.isArray(item) || item.length > 0)),
    );
  const after = JSON.parse(await readFile(settingsFile, 'utf8')) as Record<string, unknown>;
  const unlisted = run({ what: 'pi list after remove', argv: ['list', '--agent-dir', agentDir], expect: 'success' });
  if (meaningful(after) !== meaningful(before) || /azskills-pi/i.test(unlisted.output)) {
    failures += 1;
    console.log('FAIL pi remove left the package behind\n  before: ' + JSON.stringify(before) + '\n  after:  ' + JSON.stringify(after));
  } else {
    console.log('ok   pi remove left no package in the settings or the list');
  }

  // A user adds the repository URL to Pi, so the REPOSITORY ROOT is the package Pi
  // reads. Exercise exactly that: install the root into its own agent directory and
  // ask Pi's loader what it found. Without the root pi manifest this reports the one
  // catalog skill and nothing else.
  const rootAgent = path.join(scratch, 'agent-root');
  await mkdir(rootAgent, { recursive: true });
  await writeFile(path.join(rootAgent, 'settings.json'), '{}\n');
  run({ what: 'pi install <repo root>', argv: ['install', root, '--agent-dir', rootAgent], expect: 'success' }, rootAgent);
  const rootListed = run(
    { what: 'pi list (repo root)', argv: ['list', '--agent-dir', rootAgent], expect: 'success' },
    rootAgent,
  );
  if (!/azskills/i.test(rootListed.output)) {
    failures += 1;
    console.log('FAIL pi list did not report the repository-root package');
  }
  const piRoot = resolvePiPackageRoot();
  const discovered = piRoot === null ? null : await probeDiscovery(piRoot, scratch, rootAgent);
  if (discovered === null) {
    console.log(
      'NOTE repo-root discovery count could not be measured; set PI_PACKAGE_ROOT to the installed pi package to enable it',
    );
  } else {
    const want = { skills: built.skills.length, prompts: built.prompts.length, extensions: built.extensions.length };
    const got = {
      skills: discovered.skills.length,
      prompts: discovered.prompts.length,
      extensions: discovered.extensions.length,
    };
    if (JSON.stringify(got) === JSON.stringify(want) && discovered.errors.length === 0) {
      console.log(
        `ok   repo-root discovery: ${got.skills} skills, ${got.prompts} prompts, ${got.extensions} extensions, 0 errors`,
      );
    } else {
      failures += 1;
      console.log(
        `FAIL repo-root discovery expected ${JSON.stringify(want)} but got ${JSON.stringify(got)} with ${discovered.errors.length} error(s)`,
      );
      for (const error of discovered.errors) console.log('  - ' + JSON.stringify(error).slice(0, 300));
    }
  }
  run({ what: 'pi remove <repo root>', argv: ['remove', root, '--agent-dir', rootAgent], expect: 'success' }, rootAgent);

  console.log('\n--- transcript ---\n' + log.join('\n\n'));

  if (modelUnavailable) {
    // Said plainly, so no reader mistakes this run for a passing model turn.
    console.log(
      '\nNOTE A model turn could not run: this machine configures no provider credentials for an ' +
        'isolated agent directory. The package installed, loaded and uninstalled; the guard and ' +
        'tool behaviour is covered by `npm test` through the packaged extension itself.',
    );
  }
  console.log(failures === 0 ? '\nPi integration check passed.' : `\nPi integration check failed: ${failures} problem(s).`);
  if (keep) console.log('Kept the isolated directory: ' + scratch);
} finally {
  if (!keep) await rm(scratch, { recursive: true, force: true });
}

process.exitCode = failures === 0 ? 0 : 1;