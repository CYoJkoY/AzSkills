import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {lstat, mkdir, mkdtemp, open, readFile, rm, symlink, unlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {cleanup, initialize, manifestPath, register} from '../plugins/codex-plugin/taste/hooks/temp-manifest.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hook = path.join(root, 'plugins/codex-plugin/taste/hooks/temporary-files.ts');
const helper = path.join(root, 'plugins/codex-plugin/taste/hooks/temp-manifest.ts');
const fixture = await mkdtemp(path.join(tmpdir(), 'azskills-temp-manifest-'));
const session = 'test-session';
const exists = async (file: string) => lstat(file).then(() => true).catch((error: unknown) => {
  if (error !== null && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return false;
  throw error;
});
const callHook = (event: string, extra: Record<string, unknown> = {}) => {
  const result = spawnSync(process.execPath, [hook], {
    input: JSON.stringify({hook_event_name: event, cwd: fixture, session_id: session, ...extra}),
    encoding: 'utf8',
    cwd: root,
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return JSON.parse(result.stdout) as Record<string, unknown>;
};

try {
  for (const event of ['SessionStart', 'UserPromptSubmit', 'PreToolUse']) {
    const output = callHook(event);
    assert.match(JSON.stringify(output), /register its exact path/);
    assert.equal(await exists(manifestPath(fixture, session)), true);
  }
  await register(fixture, session, {path: 'render', kind: 'directory'});
  await register(fixture, session, {path: 'render/probe.txt', kind: 'file'});
  await register(fixture, session, {path: 'already-absent.txt', kind: 'file'});
  await mkdir(path.join(fixture, 'render'));
  await writeFile(path.join(fixture, 'render/probe.txt'), 'temporary');
  await writeFile(path.join(fixture, 'keep.txt'), 'deliverable');
  assert.equal(callHook('Stop').decision, undefined);
  assert.equal(await exists(path.join(fixture, 'render')), false);
  assert.equal(await exists(manifestPath(fixture, session)), false);
  assert.equal(await readFile(path.join(fixture, 'keep.txt'), 'utf8'), 'deliverable');

  const file = await initialize(fixture, session);
  await register(fixture, session, {path: 'unfinished', kind: 'directory'});
  await mkdir(path.join(fixture, 'unfinished'));
  await writeFile(path.join(fixture, 'unfinished/unregistered.txt'), 'keep');
  const stopped = callHook('Stop');
  assert.equal(stopped.decision, 'block');
  assert.equal(await exists(file), true);
  assert.equal(await exists(path.join(fixture, 'unfinished/unregistered.txt')), true);
  assert.equal(callHook('Stop', {stop_hook_active: true}).decision, 'block');
  await unlink(path.join(fixture, 'unfinished/unregistered.txt'));
  assert.equal(callHook('Stop').decision, undefined);
  assert.equal(await exists(file), false);

  await initialize(fixture, session);
  await register(fixture, session, {path: 'changed-type', kind: 'file'});
  await mkdir(path.join(fixture, 'changed-type'));
  assert.equal(callHook('Stop').decision, 'block');
  assert.equal(await exists(file), true);
  await rm(path.join(fixture, 'changed-type'), {recursive: true});
  await cleanup(fixture, session);

  await initialize(fixture, session);
  for (const invalid of ['', '.', '..', '../escape', path.join(fixture, 'absolute'), file]) {
    await assert.rejects(register(fixture, session, {path: invalid, kind: 'file'}), /relative|inside|themselves/);
  }
  await assert.rejects(register(fixture, session, {path: 'keep.txt', kind: 'file'}), /before creating/);
  await register(fixture, session, {path: 'new.txt', kind: 'file'});
  await register(fixture, session, {path: 'new.txt', kind: 'file'});
  await assert.rejects(register(fixture, session, {path: 'new.txt', kind: 'directory'}), /different type/);
  assert.equal((await readFile(file, 'utf8')).trim().split('\n').length, 2);
  await cleanup(fixture, session);

  const outside = path.join(fixture, 'outside');
  await mkdir(outside);
  await initialize(fixture, session);
  await symlink(outside, path.join(fixture, 'link'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(register(fixture, session, {path: 'link/file.txt', kind: 'file'}), /Symbolic links/);
  await unlink(path.join(fixture, 'link'));
  await register(fixture, session, {path: 'swapped', kind: 'directory'});
  await symlink(outside, path.join(fixture, 'swapped'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(callHook('Stop').decision, 'block');
  await unlink(path.join(fixture, 'swapped'));
  await cleanup(fixture, session);

  await initialize(fixture, session);
  await register(fixture, session, {path: 'must-remain.txt', kind: 'file'});
  await writeFile(path.join(fixture, 'must-remain.txt'), 'temporary');
  await writeFile(file, (await readFile(file, 'utf8')) + 'broken json\n');
  assert.equal(callHook('Stop').decision, 'block');
  assert.equal(await exists(path.join(fixture, 'must-remain.txt')), true, 'Validate the full manifest before deletion');
  assert.match(JSON.stringify(callHook('PreToolUse')), /repair the manifest/);
  await unlink(file);

  await initialize(fixture, session);
  const lock = await open(file + '.lock', 'wx');
  try {
    await assert.rejects(register(fixture, session, {path: 'busy.txt', kind: 'file'}), /busy/);
    assert.equal(callHook('Stop').decision, 'block');
    assert.equal(await exists(file), true);
  } finally {
    await lock.close();
    await unlink(file + '.lock');
  }
  await register(fixture, session, {path: 'retry.txt', kind: 'file'});
  await cleanup(fixture, session);

  await initialize(fixture, 'other-session');
  await register(fixture, 'other-session', {path: 'other.txt', kind: 'file'});
  await writeFile(path.join(fixture, 'other.txt'), 'other task');
  callHook('UserPromptSubmit');
  callHook('Stop');
  assert.equal(await exists(path.join(fixture, 'other.txt')), true);
  assert.equal(await exists(manifestPath(fixture, 'other-session')), true);
  await cleanup(fixture, 'other-session');

  const init = spawnSync(process.execPath, [helper, 'init', session], {cwd: fixture, encoding: 'utf8'});
  assert.equal(init.status, 0, init.stderr);
  const add = spawnSync(process.execPath, [helper, 'add', session, 'cli.txt'], {cwd: fixture, encoding: 'utf8'});
  assert.equal(add.status, 0, add.stderr);
  await writeFile(path.join(fixture, 'cli.txt'), 'cli');
  const clean = spawnSync(process.execPath, [helper, 'clean', session], {cwd: fixture, encoding: 'utf8'});
  assert.equal(clean.status, 0, clean.stderr);
  assert.equal(await exists(file), false);

  console.log('Temporary manifest tests passed: lifecycle hooks, registered-only cleanup, children before parents, final verification, failure retention/retry, malformed data, link/path boundaries, lock contention, session isolation, and CLI.');
} finally {
  await rm(fixture, {recursive: true, force: true});
}
