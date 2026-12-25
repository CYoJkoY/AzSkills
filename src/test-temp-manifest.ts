import assert from 'node:assert/strict';
import {execFileSync, spawn, spawnSync} from 'node:child_process';
import filesystem from 'node:fs/promises';
import {lstat, mkdir, mkdtemp, open, readFile, rm, symlink, unlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {syncBuiltinESMExports} from 'node:module';
import {mock} from 'node:test';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {artifactPrefix, cleanup, cleanupOffline, initialize, manifestPath, offlineRoots, recoverLock, register as registerEntry, removeIgnored, sweepAbandoned, taskOwner, type Entry} from '../plugins/codex-plugin/taste/hooks/temp-manifest.ts';
import {temporaryGateStep} from '../plugins/codex-plugin/taste/hooks/delivery-temporary-gate.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hook = path.join(root, 'plugins/codex-plugin/taste/hooks/temporary-files.ts');
const helper = path.join(root, 'plugins/codex-plugin/taste/hooks/temp-manifest.ts');
const fixture = await mkdtemp(path.join(tmpdir(), 'azskills-temp-manifest-'));
const pluginData = await mkdtemp(path.join(tmpdir(), 'azskills-temp-manifest-data-'));
const previousPluginData = process.env.PLUGIN_DATA;
process.env.PLUGIN_DATA = pluginData;
const session = "test-$session's`id";
const helperCommand = (action: string) => "node '" + helper.replaceAll("'", "''") + "' " + action + " '" + session.replaceAll("'", "''") + "'";
const relative = (name: string, owner = session) => artifactPrefix(owner) + name;
const temporary = (name: string, owner = session) => path.join(fixture, relative(name, owner));
const register = (directory: string, owner: string, entry: Entry) => registerEntry(directory, owner, {...entry, path: relative(entry.path, owner)});
const environment = {...process.env, PLUGIN_DATA: pluginData};
const exists = async (file: string) => lstat(file).then(() => true).catch((error: unknown) => {
  if (error !== null && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return false;
  throw error;
});
const entryStates = async (file: string): Promise<Map<string, string | undefined>> => {
  const rows = (await readFile(file, 'utf8')).trimEnd().split('\n').slice(1);
  return new Map(rows.map((row) => {
    const entry = JSON.parse(row) as {path: string; state?: string};
    return [entry.path, entry.state];
  }));
};
const callHook = (event: string, extra: Record<string, unknown> = {}, env: Record<string, string> = environment) => {
  const result = spawnSync(process.execPath, [hook], {
    input: JSON.stringify({hook_event_name: event, cwd: fixture, session_id: session, ...extra}),
    encoding: 'utf8',
    cwd: root,
    env,
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return JSON.parse(result.stdout) as Record<string, unknown>;
};
const callHookFully = (event: string, extra: Record<string, unknown> = {}, env: Record<string, string> = environment) => spawnSync(process.execPath, [hook], {
  input: JSON.stringify({hook_event_name: event, cwd: fixture, session_id: session, ...extra}),
  encoding: 'utf8',
  cwd: root,
  env,
});
const assertContinues = (output: Record<string, unknown>): void => {
  assert.equal(output.continue, true);
  assert.equal(output.decision, undefined);
  assert.equal(output.stopReason, undefined);
  assert.equal((output.hookSpecificOutput as Record<string, unknown> | undefined)?.permissionDecision, undefined);
};
const resumeWithDeadLock = () => spawnSync(process.execPath, [hook], {
  input: JSON.stringify({hook_event_name: 'PreToolUse', cwd: fixture, session_id: session}),
  encoding: 'utf8', cwd: root, env: environment, timeout: 20000,
});
const runHelper = (...arguments_: string[]): Promise<void> => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [helper, ...arguments_], {cwd: fixture, env: environment, stdio: ['ignore', 'ignore', 'pipe']});
  let errors = '';
  child.stderr.on('data', (chunk: Buffer) => { errors += String(chunk); });
  child.on('error', reject);
  child.on('close', (status) => status === 0 ? resolve() : reject(new Error(errors)));
});
const childSession = async (agent: string): Promise<string> => {
  const output = callHook('SubagentStart', {agent_id: agent});
  const context = JSON.stringify(output);
  const match = context.match(/\.tmp_azskills-([A-Za-z0-9_-]+)\.jsonl/);
  assert.ok(match);
  return Buffer.from(match[1]!, 'base64url').toString('utf8');
};

try {
  for (const event of ['SessionStart', 'UserPromptSubmit']) {
    const output = callHook(event);
    assert.match(JSON.stringify(output), /register its exact path/);
    assert.match(JSON.stringify(output), /before delivery/);
    assert.equal(await exists(manifestPath(fixture, session)), false, 'Startup guidance must not create an empty manifest');
  }
  await assert.rejects(taskOwner(tmpdir(), 'protected-root-session'), /protected/);
  const configuredSystem = path.join(fixture, 'protected-system');
  const systemChild = path.join(configuredSystem, 'child');
  await mkdir(systemChild, {recursive: true});
  const originalSystem = process.env.SystemRoot;
  process.env.SystemRoot = await filesystem.realpath(configuredSystem);
  try {
    await assert.rejects(taskOwner(systemChild, 'protected-child-session'), /protected/);
    await assert.rejects(cleanupOffline(systemChild, session), /protected/);
  } finally {
    if (originalSystem === undefined) delete process.env.SystemRoot;
    else process.env.SystemRoot = originalSystem;
  }
  const unrelatedRoot = await mkdtemp(path.join(tmpdir(), 'azskills-unrelated-root-'));
  try {
    await taskOwner(fixture, 'root-bound-session');
    await assert.rejects(taskOwner(unrelatedRoot, 'root-bound-session'), /does not own this path/);
  } finally {
    await rm(unrelatedRoot, {recursive: true, force: true});
  }
  assert.deepEqual(callHook('PreToolUse'), {continue: true});
  assert.equal(await exists(manifestPath(fixture, session)), false, 'Tools must not create an empty manifest');
  await register(fixture, session, {path: 'render', kind: 'directory'});
  await register(fixture, session, {path: 'render/probe.txt', kind: 'file'});
  await register(fixture, session, {path: 'already-absent.txt', kind: 'file'});
  await mkdir(temporary('render'));
  await writeFile(temporary('render/probe.txt'), 'temporary');
  await writeFile(path.join(fixture, 'keep.txt'), 'deliverable');
  assert.equal(callHook('Stop').decision, undefined);
  assert.equal(await exists(temporary('render')), false);
  assert.equal(await exists(manifestPath(fixture, session)), false);
  assert.equal(await readFile(path.join(fixture, 'keep.txt'), 'utf8'), 'deliverable');

  await runHelper('add', session, relative('after-clean.txt'));
  await writeFile(temporary('after-clean.txt'), 'temporary');
  await runHelper('clean', session);
  assert.equal(await exists(temporary('after-clean.txt')), false);
  for (const event of ['PreToolUse', 'SessionStart', 'UserPromptSubmit', 'PreToolUse', 'Stop', 'Stop']) {
    assertContinues(callHook(event));
    assert.equal(await exists(manifestPath(fixture, session)), false, event + ' must not recreate a cleaned manifest');
    assert.equal(await exists(manifestPath(fixture, session) + '.lock'), false);
  }
  const idleChild = await childSession('idle-child');
  assert.equal(await exists(manifestPath(fixture, idleChild)), false, 'An idle child needs no cleanup manifest');
  assertContinues(callHook('PreToolUse', {session_id: idleChild}));
  assertContinues(callHook('Stop'));
  assert.equal(await exists(manifestPath(fixture, idleChild)), false);
  await runHelper('add', session, relative('registered-again.txt'));
  assert.equal(await exists(manifestPath(fixture, session)), true, 'New registration must recreate the manifest');
  await writeFile(temporary('registered-again.txt'), 'temporary');
  await runHelper('clean', session);
  assert.equal(await exists(temporary('registered-again.txt')), false);
  assert.equal(await exists(manifestPath(fixture, session)), false);

  const file = await initialize(fixture, session);
  await register(fixture, session, {path: 'unfinished', kind: 'directory'});
  await mkdir(temporary('unfinished'));
  await writeFile(temporary('unfinished/unregistered.txt'), 'keep');
  await register(fixture, session, {path: 'independent.txt', kind: 'file'});
  await writeFile(temporary('independent.txt'), 'remove despite directory failure');
  const stopped = callHook('Stop');
  assertContinues(stopped);
  assert.equal(await exists(temporary('independent.txt')), false);
  assert.equal(await exists(file), true);
  assert.equal(await exists(temporary('unfinished/unregistered.txt')), true);
  const failedCleanup = await readFile(file, 'utf8');
  for (const event of ['PreToolUse', 'SessionStart', 'UserPromptSubmit']) {
    assertContinues(callHook(event));
    assert.equal(await readFile(file, 'utf8'), failedCleanup, 'Lifecycle hooks must preserve failed cleanup records');
  }
  const repeated = callHook('Stop', {stop_hook_active: true});
  assertContinues(repeated);
  assert.equal(await exists(file), true);
  await unlink(temporary('unfinished/unregistered.txt'));
  assert.equal(callHook('Stop').decision, undefined);
  assert.equal(await exists(file), false);

  await initialize(fixture, session);
  await register(fixture, session, {path: 'changed-type', kind: 'file'});
  await mkdir(temporary('changed-type'));
  assertContinues(callHook('Stop'));
  assert.equal(await exists(file), true);
  await rm(temporary('changed-type'), {recursive: true});
  await cleanup(fixture, session);

  callHook('SessionStart');
  const firstChild = await childSession('first-child');
  const secondChild = await childSession('second-child');
  for (const [owner, name] of [[session, 'parent.txt'], [firstChild, 'first.txt'], [secondChild, 'second.txt']] as const) {
    await register(fixture, owner, {path: name, kind: 'file'});
    await writeFile(temporary(name, owner), name);
  }
  callHook('PreToolUse', {session_id: 'first-child'});
  assert.equal(await exists(manifestPath(fixture, firstChild)), true);
  await register(fixture, firstChild, {path: 'shared-absent.txt', kind: 'file'});
  await assert.rejects(registerEntry(fixture, secondChild, {path: relative('shared-absent.txt', firstChild), kind: 'file'}), /session artifact prefix/);
  callHook('Stop', {session_id: 'first-child'});
  assert.equal(await exists(temporary('first.txt', firstChild)), false);
  assert.equal(await exists(temporary('parent.txt')), true);
  assert.equal(await exists(temporary('second.txt', secondChild)), true);
  callHook('PreToolUse', {session_id: 'second-child'});
  callHook('Stop');
  assert.equal(await exists(temporary('parent.txt')), false);
  assert.equal(await exists(temporary('second.txt', secondChild)), false);
  assert.equal(await exists(manifestPath(fixture, secondChild)), false);

  callHook('SessionStart');
  const deferredChild = await childSession('deferred-child');
  callHook('PreToolUse', {session_id: 'deferred-child'});
  await register(fixture, deferredChild, {path: 'deferred.txt', kind: 'file'});
  await writeFile(temporary('deferred.txt', deferredChild), 'child');
  await runHelper('clean', session);
  assert.equal(await exists(temporary('deferred.txt', deferredChild)), false);
  assert.equal(await exists(manifestPath(fixture, deferredChild)), false);

  callHook('SessionStart');
  const brokenChild = await childSession('broken-child');
  const healthyChild = await childSession('healthy-child');
  for (const owner of [session, brokenChild, healthyChild]) {
    await register(fixture, owner, {path: 'isolation.txt', kind: 'file'});
    await writeFile(temporary('isolation.txt', owner), owner);
  }
  const brokenManifest = manifestPath(fixture, brokenChild);
  const validChildManifest = await readFile(brokenManifest, 'utf8');
  await writeFile(brokenManifest, validChildManifest + 'broken json\n');
  assertContinues(callHook('Stop'));
  assert.equal(await exists(temporary('isolation.txt', session)), false);
  assert.equal(await exists(temporary('isolation.txt', healthyChild)), false);
  assert.equal(await exists(temporary('isolation.txt', brokenChild)), true);
  await writeFile(brokenManifest, validChildManifest);
  assertContinues(callHook('Stop'));
  assert.equal(await exists(temporary('isolation.txt', brokenChild)), false);

  const nested = path.join(fixture, 'nested');
  await mkdir(nested);
  callHook('SessionStart');
  await register(fixture, session, {path: 'from-nested.txt', kind: 'file'});
  await writeFile(temporary('from-nested.txt'), 'owned by the initial root');
  callHook('PreToolUse', {cwd: nested});
  assert.equal(callHook('Stop', {cwd: nested}).decision, undefined);
  assert.equal(await exists(temporary('from-nested.txt')), false);

  await initialize(fixture, session);
  for (const invalid of ['', '.', '..', '../escape', path.join(fixture, 'absolute'), file]) {
    await assert.rejects(registerEntry(fixture, session, {path: invalid, kind: 'file'}), /relative|inside|themselves/);
  }
  await assert.rejects(registerEntry(fixture, session, {path: 'unscoped.txt', kind: 'file'}), /session artifact prefix/);
  await writeFile(temporary('keep.txt'), 'pre-existing');
  await assert.rejects(register(fixture, session, {path: 'keep.txt', kind: 'file'}), /before creating/);
  await register(fixture, session, {path: 'new.txt', kind: 'file'});
  await register(fixture, session, {path: 'new.txt', kind: 'file'});
  await assert.rejects(register(fixture, session, {path: 'new.txt', kind: 'directory'}), /different type/);
  assert.equal((await readFile(file, 'utf8')).trim().split('\n').length, 2);
  await cleanup(fixture, session);
  await assertResumableStates();
  await assertInterruptedJournal();

  const outside = path.join(fixture, 'outside');
  await mkdir(outside);
  await initialize(fixture, session);
  await symlink(outside, temporary('link'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(register(fixture, session, {path: 'link/file.txt', kind: 'file'}), /Symbolic links/);
  await unlink(temporary('link'));
  await register(fixture, session, {path: 'swapped', kind: 'directory'});
  await symlink(outside, temporary('swapped'), process.platform === 'win32' ? 'junction' : 'dir');
  assertContinues(callHook('Stop'));
  const linkCommand = "Remove-Item -LiteralPath '" + temporary('swapped').replaceAll("'", "''") + "'";
  const linkRepair = callHook('PreToolUse', {tool_name: 'exec_command', tool_input: {cmd: linkCommand}});
  assertContinues(linkRepair);
  assert.equal(await exists(file), true);
  const removedLink = spawnSync('pwsh', ['-NoLogo', '-NoProfile', '-Command', linkCommand], {cwd: fixture, env: environment, encoding: 'utf8'});
  assert.equal(removedLink.status, 0, removedLink.stderr);
  assert.equal(callHook('Stop').decision, undefined);
  assert.equal(await exists(outside), true);

  await initialize(fixture, session);
  await register(fixture, session, {path: 'must-remain.txt', kind: 'file'});
  await writeFile(temporary('must-remain.txt'), 'temporary');
  await writeFile(file, (await readFile(file, 'utf8')) + 'broken json\n');
  const warning = spawnSync(process.execPath, [hook], {
    input: JSON.stringify({hook_event_name: 'Stop', cwd: fixture, session_id: session, stop_hook_active: true}),
    cwd: root,
    env: environment,
    encoding: 'utf8',
  });
  assert.equal(warning.status, 0, warning.stderr);
  assert.match(warning.stderr, /maintenance incomplete/);
  assert.match(warning.stderr, /inspect/);
  assert.match(warning.stderr, /clean/);
  assertContinues(JSON.parse(warning.stdout) as Record<string, unknown>);
  assertContinues(callHook('Stop'));
  assert.equal(await exists(temporary('must-remain.txt')), true, 'Validate the full manifest before deletion');
  const continued = callHook('PreToolUse', {tool_name: 'exec_command', tool_input: {cmd: 'git status --short'}});
  assertContinues(continued);
  for (const event of ['SessionStart', 'UserPromptSubmit', 'SubagentStart']) {
    assertContinues(callHook(event, event === 'SubagentStart' ? {agent_id: session, session_id: 'parent-session'} : {}));
  }
  const repair = callHook('PreToolUse', {tool_name: 'exec_command', tool_input: {cmd: helperCommand('clean')}});
  assertContinues(repair);
  const inspectCommand = helperCommand('inspect');
  const inspection = callHook('PreToolUse', {tool_name: 'exec_command', tool_input: {cmd: inspectCommand}});
  assertContinues(inspection);
  const inspected = spawnSync('pwsh', ['-NoLogo', '-NoProfile', '-Command', inspectCommand], {cwd: fixture, env: environment, encoding: 'utf8'});
  assert.equal(inspected.status, 0, inspected.stderr);
  assert.equal(inspected.stdout, await readFile(file, 'utf8'));
  const manifestRepair = callHook('PreToolUse', {tool_name: 'apply_patch', tool_input: {input: '*** Begin Patch\n*** Update File: ' + file.replaceAll('\\', '/') + '\n@@\n-broken json\n*** End Patch\n'}});
  assertContinues(manifestRepair);
  await writeFile(file, inspected.stdout.replace('broken json\n', ''));
  const cleanCommand = helperCommand('clean');
  const cleaned = spawnSync('pwsh', ['-NoLogo', '-NoProfile', '-Command', cleanCommand], {cwd: fixture, env: environment, encoding: 'utf8'});
  assert.equal(cleaned.status, 0, cleaned.stderr);
  assert.equal(await exists(temporary('must-remain.txt')), false);
  assert.equal(await exists(file), false);

  await initialize(fixture, session);
  const lock = await open(file + '.lock', 'wx');
  try {
    await assert.rejects(register(fixture, session, {path: 'busy.txt', kind: 'file'}), /busy/);
    assertContinues(callHook('Stop'));
    assert.equal(await exists(file), true);
  } finally {
    await lock.close();
    await unlink(file + '.lock');
  }
  await register(fixture, session, {path: 'retry.txt', kind: 'file'});
  await cleanup(fixture, session);

  await Promise.all([runHelper('init', session), runHelper('init', session)]);
  await Promise.all(Array.from({length: 8}, (_, index) => runHelper('add', session, relative('concurrent-' + index + '.txt'))));
  assert.equal((await readFile(file, 'utf8')).trim().split('\n').length, 9);
  const delayedLock = await open(file + '.lock', 'wx');
  const waiting = runHelper('add', session, relative('waited.txt'));
  await new Promise((resolve) => setTimeout(resolve, 150));
  await delayedLock.close();
  await unlink(file + '.lock');
  await waiting;
  await cleanup(fixture, session);

  await initialize(fixture, session);
  await writeFile(file + '.lock', JSON.stringify({pid: process.pid}));
  await assert.rejects(register(fixture, session, {path: 'busy.txt', kind: 'file'}), /busy/);
  await unlink(file + '.lock');
  const exited = spawnSync(process.execPath, ['-e', ''], {encoding: 'utf8'});
  await writeFile(file + '.lock', JSON.stringify({pid: exited.pid}));
  const resumed = resumeWithDeadLock();
  assert.equal(resumed.status, 0, resumed.stderr);
  assert.equal(await exists(file + '.lock'), false);
  await cleanup(fixture, session);

  await initialize(fixture, session);
  await writeFile(file + '.lock', JSON.stringify({pid: process.pid}));
  await assert.rejects(recoverLock(fixture, session), /still running/);
  assert.equal(await exists(file + '.lock'), true);
  await unlink(file + '.lock');
  await writeFile(file + '.lock', JSON.stringify({pid: exited.pid}));
  const recover = callHook('PreToolUse', {tool_name: 'exec_command', tool_input: {cmd: helperCommand('recover-lock')}});
  assertContinues(recover);
  await runHelper('recover-lock', session);
  assert.equal(await exists(file + '.lock'), false);
  assert.equal(await exists(file), true);
  assert.equal(callHook('Stop').decision, undefined);

  await assertConcurrentLockRecovery(exited.pid);

  for (const target of [file, file + '.lock']) {
    await initialize(fixture, session);
    await register(fixture, session, {path: 'release-probe.txt', kind: 'file'});
    await writeFile(temporary('release-probe.txt'), 'probe');
    const originalUnlink = filesystem.unlink;
    const injected = mock.method(filesystem, 'unlink', async (location: Parameters<typeof filesystem.unlink>[0]) => {
      if (String(location) === target) throw new Error('injected unlink failure: ' + target);
      await originalUnlink(location);
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(cleanup(fixture, session), /injected unlink failure/);
      assert.equal(await exists(file), true, 'Recovery manifest must survive finalization failure');
    } finally {
      injected.mock.restore();
      syncBuiltinESMExports();
    }
    if (await exists(file + '.lock')) await unlink(file + '.lock');
    await cleanup(fixture, session);
  }

  await initialize(fixture, session);
  await register(fixture, session, {path: 'error-cause', kind: 'directory'});
  await mkdir(temporary('error-cause'));
  await writeFile(temporary('error-cause/keep.txt'), 'unregistered');
  const originalUnlink = filesystem.unlink;
  const releaseError = mock.method(filesystem, 'unlink', async (location: Parameters<typeof filesystem.unlink>[0]) => {
    if (String(location) === file + '.lock') throw new Error('release failed');
    await originalUnlink(location);
  });
  syncBuiltinESMExports();
  try {
    await assert.rejects(cleanup(fixture, session), (error: unknown) => {
      assert.ok(error instanceof AggregateError);
      assert.equal(error.errors.length, 2);
      assert.match(error.message, /ENOTEMPTY|EEXIST/);
      assert.match(error.message, /release failed/);
      return true;
    });
  } finally {
    releaseError.mock.restore();
    syncBuiltinESMExports();
  }
  await unlink(file + '.lock');
  await unlink(temporary('error-cause/keep.txt'));
  await cleanup(fixture, session);

  await assertAbandonedSessionSweep();
  await assertOfflineCleanup();

  const init = spawnSync(process.execPath, [helper, 'init', session], {cwd: fixture, env: environment, encoding: 'utf8'});
  assert.equal(init.status, 0, init.stderr);
  const add = spawnSync(process.execPath, [helper, 'add', session, relative('cli.txt')], {cwd: fixture, env: environment, encoding: 'utf8'});
  assert.equal(add.status, 0, add.stderr);
  await writeFile(temporary('cli.txt'), 'cli');
  const clean = spawnSync(process.execPath, [helper, 'clean', session], {cwd: fixture, env: environment, encoding: 'utf8'});
  assert.equal(clean.status, 0, clean.stderr);
  assert.equal(await exists(file), false);

  const deliveryStop = spawnSync(process.execPath, [path.join(root, 'plugins/codex-plugin/hooks/delivery-stop.ts')], {
    cwd: fixture,
    env: {...process.env, PLUGIN_DATA: pluginData},
    input: JSON.stringify({hook_event_name: 'Stop', session_id: session, turn_id: 'composition', last_assistant_message: 'Cleanup verified.', stop_hook_active: false}),
    encoding: 'utf8',
  });
  assert.equal(deliveryStop.status, 0, deliveryStop.stderr);
  assert.doesNotMatch(deliveryStop.stdout, /"decision":"block"/);
  assert.equal(callHook('Stop').decision, undefined);

  process.stdout.write('Temporary manifest tests passed: lifecycle, child ownership, fixed roots, registered-only cleanup, failure retention, concurrency, Stop composition, boundaries, and CLI.\n');
} finally {
  await rm(fixture, {recursive: true, force: true});
  await rm(pluginData, {recursive: true, force: true});
  if (previousPluginData === undefined) delete process.env.PLUGIN_DATA;
  else process.env.PLUGIN_DATA = previousPluginData;
}

async function assertAbandonedSessionSweep(): Promise<void> {
  const emptyCodexHome = path.join(fixture, 'codex-home');
  await mkdir(emptyCodexHome);
  const env = {...environment, CODEX_HOME: emptyCodexHome};
  const abandoned = 'abandoned-session';
  await initialize(fixture, abandoned);
  await register(fixture, abandoned, {path: 'other.txt', kind: 'file'});
  await register(fixture, abandoned, {path: 'other-dir', kind: 'directory'});
  await register(fixture, abandoned, {path: 'other-dir/child.txt', kind: 'file'});
  await mkdir(temporary('other-dir', abandoned));
  await writeFile(temporary('other.txt', abandoned), 'other task');
  await writeFile(temporary('other-dir/child.txt', abandoned), 'other task');

  // A recent session must survive the sweep, even when it is not the current one.
  callHook('UserPromptSubmit', {}, env);
  callHook('Stop', {}, env);
  assert.equal(await exists(temporary('other.txt', abandoned)), true);
  assert.equal(await exists(manifestPath(fixture, abandoned)), true);

  // A session with an active manifest lock is never treated as abandoned.
  const old = new Date(Date.now() - 5 * 60 * 60 * 1000);
  await filesystem.utimes(manifestPath(fixture, abandoned), old, old);
  await writeFile(manifestPath(fixture, abandoned) + '.lock', JSON.stringify({pid: process.pid}));
  let report = await sweepAbandoned(fixture, session, {codexHome: emptyCodexHome});
  assert.equal(report.cleaned, 0);
  assert.equal(await exists(temporary('other.txt', abandoned)), true);
  await unlink(manifestPath(fixture, abandoned) + '.lock');

  // Once inactive long enough, the manifest is resumed and cleaned by the next conversation.
  report = await sweepAbandoned(fixture, session, {codexHome: emptyCodexHome});
  assert.equal(report.cleaned, 3);
  assert.equal(report.sessions, 1);
  assert.equal(await exists(temporary('other.txt', abandoned)), false);
  assert.equal(await exists(temporary('other-dir', abandoned)), false);
  assert.equal(await exists(manifestPath(fixture, abandoned)), false);

  // A live transcript keeps its session out of the sweep even after manifest inactivity.
  const live = '01a20000-0000-7000-8000-000000000001';
  await initialize(fixture, live);
  await register(fixture, live, {path: 'live.txt', kind: 'file'});
  await writeFile(temporary('live.txt', live), 'live task');
  await filesystem.utimes(manifestPath(fixture, live), old, old);
  const rollout = path.join(emptyCodexHome, 'sessions', '2026', '12', '14', 'rollout-2026-12-14T06-00-00-' + live + '.jsonl');
  await mkdir(path.dirname(rollout), {recursive: true});
  await writeFile(rollout, '{}\n');
  report = await sweepAbandoned(fixture, session, {codexHome: emptyCodexHome});
  assert.equal(report.cleaned, 0);
  assert.equal(await exists(temporary('live.txt', live)), true);
  assert.equal(await exists(manifestPath(fixture, live)), true);
  await filesystem.utimes(rollout, old, old);
  report = await sweepAbandoned(fixture, session, {codexHome: emptyCodexHome});
  assert.equal(report.cleaned, 1);
  assert.equal(await exists(temporary('live.txt', live)), false);

  // Without a manifest, artifacts are reclaimed only after inactivity and only by exact prefix.
  const orphan = 'orphan-session';
  await taskOwner(fixture, orphan);
  await register(fixture, orphan, {path: 'orphan.txt', kind: 'file'});
  await writeFile(temporary('orphan.txt', orphan), 'orphan');
  await unlink(manifestPath(fixture, orphan));
  assertContinues(callHook('Stop', {session_id: orphan, stop_hook_active: true}));
  await writeFile(temporary('unrelated.txt'), 'keep');
  report = await sweepAbandoned(fixture, session, {codexHome: emptyCodexHome});
  assert.equal(report.cleaned, 0, 'Recent orphaned artifacts must be left alone');
  await filesystem.utimes(temporary('orphan.txt', orphan), old, old);
  report = await sweepAbandoned(fixture, session, {codexHome: emptyCodexHome});
  assert.equal(report.cleaned, 1);
  assert.equal(report.sessions, 1);
  assert.equal(await exists(temporary('orphan.txt', orphan)), false);
  assert.equal(await exists(temporary('unrelated.txt')), true);
  await unlink(temporary('unrelated.txt'));

  // The lifecycle hook performs the sweep for the root session on prompts and reports no errors.
  const leftover = 'leftover-session';
  await initialize(fixture, leftover);
  await register(fixture, leftover, {path: 'leftover.txt', kind: 'file'});
  await writeFile(temporary('leftover.txt', leftover), 'leftover');
  await filesystem.utimes(manifestPath(fixture, leftover), old, old);
  const hookResult = callHookFully('UserPromptSubmit', {}, env);
  assert.equal(hookResult.status, 0, hookResult.stderr);
  assert.equal(hookResult.stderr, '');
  assert.equal(await exists(temporary('leftover.txt', leftover)), false);
  assert.equal(await exists(manifestPath(fixture, leftover)), false);

  // Tool-time hooks do not sweep; the prompt and session boundaries own that work.
  const toolLeftover = 'tool-leftover-session';
  await initialize(fixture, toolLeftover);
  await register(fixture, toolLeftover, {path: 'tool-leftover.txt', kind: 'file'});
  await writeFile(temporary('tool-leftover.txt', toolLeftover), 'leftover');
  await filesystem.utimes(manifestPath(fixture, toolLeftover), old, old);
  callHook('PreToolUse');
  assert.equal(await exists(temporary('tool-leftover.txt', toolLeftover)), true);
  callHook('UserPromptSubmit', {}, env);
  assert.equal(await exists(temporary('tool-leftover.txt', toolLeftover)), false);
  await callHook('Stop', {}, env);
}

async function assertOfflineCleanup(): Promise<void> {
  const projectParent = await mkdtemp(path.join(tmpdir(), 'azskills-offline-'));
  const project = path.join(projectParent, 'project');
  const siblingProject = path.join(projectParent, 'project-sibling');
  await mkdir(project);
  await mkdir(siblingProject);
  const artifact = (name: string, owner = session) => path.join(project, relative(name, owner));
  const old = new Date(Date.now() - 5 * 60 * 60 * 1000);
  const gate = async (command: string): Promise<Record<string, unknown> | undefined> => {
    const result = await temporaryGateStep(JSON.stringify({hook_event_name: 'PreToolUse', tool_name: 'exec_command', tool_input: {cmd: command}, cwd: project, session_id: session}));
    return result.stdout?.hookSpecificOutput as Record<string, unknown> | undefined;
  };
  try {
    execFileSync('git', ['init', '--quiet'], {cwd: project, stdio: ['ignore', 'ignore', 'ignore']});
    await writeFile(path.join(project, '.gitignore'), '*.pyc\n!normal.pyc\nempty-build/\nnonempty-build/\nignored-link/\n.tmp_*\n');
    await writeFile(path.join(project, 'selected file.pyc'), 'optional');
    await writeFile(path.join(project, 'unselected.pyc'), 'keep by default');
    await writeFile(path.join(project, 'normal.pyc'), 'not ignored');
    await writeFile(path.join(project, 'tracked.pyc'), 'tracked');
    execFileSync('git', ['add', '-f', 'tracked.pyc'], {cwd: project, stdio: ['ignore', 'ignore', 'ignore']});
    await writeFile(path.join(project, '.git', 'info', 'exclude'), 'local-only.txt\n');
    await writeFile(path.join(project, 'local-only.txt'), 'locally excluded');
    await mkdir(path.join(project, 'empty-build'));
    await mkdir(path.join(project, 'nonempty-build'));
    await writeFile(path.join(project, 'nonempty-build', 'output.bin'), 'build output');
    await writeFile(path.join(siblingProject, 'outside.pyc'), 'outside');
    await symlink(siblingProject, path.join(project, 'ignored-link'), process.platform === 'win32' ? 'junction' : 'dir');
    await writeFile(path.join(project, '.tmp_azskills-preserve.txt'), 'lifecycle state');
    const optional = spawnSync(process.execPath, [helper, 'remove-ignored', 'optional-removal-session', 'selected file.pyc'], {cwd: project, env: environment, encoding: 'utf8'});
    assert.equal(optional.status, 0, optional.stderr);
    assert.equal(await exists(path.join(project, 'selected file.pyc')), false);
    assert.equal(await removeIgnored(project, 'empty-build'), true);
    assert.equal(await exists(path.join(project, 'empty-build')), false);
    assert.equal(await removeIgnored(project, 'empty-build'), false);
    for (const [target, reason] of [
      ['tracked.pyc', /untracked/],
      ['normal.pyc', /ignore/],
      ['local-only.txt', /\.gitignore/],
      ['nonempty-build', /ENOTEMPTY|EEXIST/],
      ['.tmp_azskills-preserve.txt', /lifecycle/],
      ['ignored-link/outside.pyc', /symbolic links or junctions/],
      ['../project-sibling/outside.pyc', /inside the task root/],
    ] as const) {
      await assert.rejects(removeIgnored(project, target), reason);
      assert.equal(await exists(path.join(project, target)), true);
    }

    await taskOwner(siblingProject, 'sibling-prefix-session');
    const roots = await offlineRoots(project, {staleMs: -1, now: Date.now() + 1});
    assert.equal(roots.some((root) => path.resolve(root) === path.resolve(siblingProject)), false, 'Sibling paths with similar names must not be treated as project children');

    // Registered leftovers from an inactive session are reclaimed by exact path.
    const registered = 'offline-registered-session';
    await initialize(project, registered);
    await register(project, registered, {path: 'registered.txt', kind: 'file'});
    await writeFile(artifact('registered.txt', registered), 'registered');
    await filesystem.utimes(manifestPath(project, registered), old, old);
    let report = await cleanupOffline(project, session);
    assert.equal(report.cleaned, 1);
    assert.equal(await exists(artifact('registered.txt', registered)), false);
    assert.equal(await exists(manifestPath(project, registered)), false);

    // A session still holding its lock is never reclaimed, even when old.
    const locked = 'offline-locked-session';
    await initialize(project, locked);
    await register(project, locked, {path: 'locked.txt', kind: 'file'});
    await writeFile(artifact('locked.txt', locked), 'locked');
    await writeFile(manifestPath(project, locked) + '.lock', JSON.stringify({pid: process.pid}));
    await filesystem.utimes(manifestPath(project, locked), old, old);
    report = await cleanupOffline(project, session);
    assert.ok(report.kept >= 1, 'A live lock must keep its session');
    assert.equal(await exists(artifact('locked.txt', locked)), true);
    await unlink(manifestPath(project, locked) + '.lock');
    report = await cleanupOffline(project, session);
    assert.equal(await exists(artifact('locked.txt', locked)), false);
    assert.equal(await exists(manifestPath(project, locked)), false);

    // A lost manifest reclaims only what it can prove disposable: an old
    // non-empty directory stays and blocks delivery until it is inspected.
    const orphan = 'offline-orphan-session';
    await taskOwner(project, orphan);
    await register(project, orphan, {path: 'orphan-dir', kind: 'directory'});
    await mkdir(artifact('orphan-dir', orphan));
    await writeFile(artifact('orphan-dir/unregistered.txt', orphan), 'unregistered');
    await unlink(manifestPath(project, orphan));
    await filesystem.utimes(artifact('orphan-dir/unregistered.txt', orphan), old, old);
    await filesystem.utimes(artifact('orphan-dir', orphan), old, old);
    report = await cleanupOffline(project, session);
    assert.ok(report.kept >= 1);
    assert.equal(await exists(artifact('orphan-dir/unregistered.txt', orphan)), true);
    assert.equal((await gate('git status --short'))?.permissionDecision, undefined);
    assert.equal((await gate('git commit -m "x"'))?.permissionDecision, 'deny');
    assert.equal((await gate('gh pr create --draft'))?.permissionDecision, 'deny');

    await unlink(artifact('orphan-dir/unregistered.txt', orphan));
    await filesystem.utimes(artifact('orphan-dir', orphan), old, old);
    report = await cleanupOffline(project, session);
    assert.equal(report.kept, 0);
    assert.equal(await exists(artifact('orphan-dir', orphan)), false);
    const clearedGate = await gate('git commit -m "x"');
    assert.equal(clearedGate?.permissionDecision, undefined, JSON.stringify(clearedGate));
    assert.equal(await exists(path.join(project, 'unselected.pyc')), true, 'Delivery leaves optional ignored files alone');
    const cleanStop = callHookFully('Stop', {cwd: project, session_id: 'offline-clean-stop-session'});
    assert.equal(cleanStop.status, 0, cleanStop.stderr);
    assert.equal((JSON.parse(cleanStop.stdout) as Record<string, unknown>).decision, undefined);
    assert.equal(await exists(path.join(project, 'unselected.pyc')), true, 'Stop leaves optional ignored files alone');

    // Stop interrupts once for an unresolved leftover, then reports instead of looping.
    const blocking = 'stop-block-session';
    await taskOwner(project, blocking);
    await register(project, blocking, {path: 'blocking', kind: 'directory'});
    await mkdir(artifact('blocking', blocking));
    await writeFile(artifact('blocking/unregistered.txt', blocking), 'unregistered');
    await unlink(manifestPath(project, blocking));
    await filesystem.utimes(artifact('blocking/unregistered.txt', blocking), old, old);
    await filesystem.utimes(artifact('blocking', blocking), old, old);
    const firstStop = callHookFully('Stop', {cwd: project, session_id: 'offline-stop-session', stop_hook_active: false});
    assert.equal(firstStop.status, 0, firstStop.stderr);
    const firstOutput = JSON.parse(firstStop.stdout) as Record<string, unknown>;
    assert.equal(firstOutput.decision, 'block');
    assert.match(String(firstOutput.reason), /unregistered|kept|temporary/i);
    const secondStop = callHookFully('Stop', {cwd: project, session_id: 'offline-stop-session', stop_hook_active: true});
    assert.equal(secondStop.status, 0, secondStop.stderr);
    assert.equal((JSON.parse(secondStop.stdout) as Record<string, unknown>).decision, undefined);
    await unlink(artifact('blocking/unregistered.txt', blocking));
    await filesystem.utimes(artifact('blocking', blocking), old, old);
    await cleanupOffline(project, session);
    assert.equal(await exists(artifact('blocking', blocking)), false);
  } finally {
    await rm(projectParent, {recursive: true, force: true});
  }
}

async function assertResumableStates(): Promise<void> {
  const file = await initialize(fixture, session);
  await register(fixture, session, {path: 'blocked', kind: 'directory'});
  await mkdir(temporary('blocked'));
  await writeFile(temporary('blocked/unregistered.txt'), 'keep');
  await register(fixture, session, {path: 'never-created.txt', kind: 'file'});
  await register(fixture, session, {path: 'removed.txt', kind: 'file'});
  await writeFile(temporary('removed.txt'), 'remove');
  await register(fixture, session, {path: 'removed.txt', kind: 'file'});
  assert.equal((await entryStates(file)).get(relative('never-created.txt')), 'present');
  assertContinues(callHook('Stop'));
  const states = await entryStates(file);
  assert.equal(states.get(relative('blocked')), 'present');
  assert.equal(states.get(relative('never-created.txt')), 'absent');
  assert.equal(states.get(relative('removed.txt')), 'absent');
  assert.doesNotMatch(await readFile(file, 'utf8'), /deleted/);
  await writeFile(temporary('never-created.txt'), 'new occupant');
  await writeFile(temporary('removed.txt'), 'new occupant');
  const originalLstat = filesystem.lstat;
  const guarded = mock.method(filesystem, 'lstat', async (location: Parameters<typeof filesystem.lstat>[0]) => {
    assert.notEqual(String(location), temporary('never-created.txt'), 'Absent entries must not be inspected');
    assert.notEqual(String(location), temporary('removed.txt'), 'Absent entries must not be inspected');
    return originalLstat(location);
  });
  syncBuiltinESMExports();
  try {
    await initialize(fixture, session);
    await assert.rejects(cleanup(fixture, session), /ENOTEMPTY|EEXIST/);
  } finally {
    guarded.mock.restore();
    syncBuiltinESMExports();
  }
  await assert.rejects(register(fixture, session, {path: 'never-created.txt', kind: 'file'}), /before creating/);
  await unlink(temporary('never-created.txt'));
  await register(fixture, session, {path: 'never-created.txt', kind: 'file'});
  assert.equal((await entryStates(file)).get(relative('never-created.txt')), 'present');
  await writeFile(temporary('never-created.txt'), 'explicitly registered again');
  await unlink(temporary('blocked/unregistered.txt'));
  await cleanup(fixture, session);
  assert.equal(await exists(temporary('never-created.txt')), false);
  assert.equal(await readFile(temporary('removed.txt'), 'utf8'), 'new occupant');
  await unlink(temporary('removed.txt'));
}

async function assertInterruptedJournal(): Promise<void> {
  const file = await initialize(fixture, session);
  const header = (await readFile(file, 'utf8')).split('\n')[0]!;
  await writeFile(file, header.slice(0, 12));
  await initialize(fixture, session);
  assert.equal(await readFile(file, 'utf8'), header + '\n');
  await register(fixture, session, {path: 'interrupted.txt', kind: 'file'});
  const registered = await readFile(file, 'utf8');
  await writeFile(temporary('interrupted.txt'), 'retain committed registration');
  await writeFile(file, registered + '{"path":"partial');
  await initialize(fixture, session);
  assert.equal(await readFile(file, 'utf8'), registered);
  await register(fixture, session, {path: 'interrupted.txt', kind: 'file'});
  await writeFile(file, registered.trimEnd());
  await initialize(fixture, session);
  assert.equal(await readFile(file, 'utf8'), registered);
  await cleanup(fixture, session);

  await initialize(fixture, session);
  const legacy = {path: relative('legacy.txt'), kind: 'file'};
  await writeFile(file, header + '\n' + JSON.stringify(legacy) + '\n');
  await writeFile(temporary('legacy.txt'), 'legacy registration');
  await cleanup(fixture, session);
  assert.equal(await exists(temporary('legacy.txt')), false);

  await assertInterruptedStateWrite();
}

async function assertInterruptedStateWrite(): Promise<void> {
  const file = await initialize(fixture, session);
  for (const name of ['first.txt', 'later.txt']) {
    await register(fixture, session, {path: name, kind: 'file'});
    await writeFile(temporary(name), 'registered');
  }
  const committed = await readFile(file, 'utf8');
  const originalOpen = filesystem.open;
  const interrupted = mock.method(filesystem, 'open', async (...arguments_: Parameters<typeof filesystem.open>) => {
    const handle = await originalOpen(...arguments_);
    if (String(arguments_[0]) !== file || arguments_[1] !== 'a') return handle;
    const originalWrite = handle.writeFile.bind(handle);
    mock.method(handle, 'writeFile', async (data: Parameters<typeof handle.writeFile>[0]) => {
      if (!String(data).includes('"state":"absent"')) return originalWrite(data);
      await originalWrite(String(data).slice(0, 15));
      throw new Error('interrupted state append');
    });
    return handle;
  });
  syncBuiltinESMExports();
  try {
    await assert.rejects(cleanup(fixture, session), /state could not be committed/);
    assert.equal(await exists(temporary('first.txt')), false);
    assert.equal(await exists(temporary('later.txt')), true);
  } finally {
    interrupted.mock.restore();
    syncBuiltinESMExports();
  }
  await writeFile(temporary('first.txt'), 'new occupant after interrupted deletion');
  await initialize(fixture, session);
  assert.equal(await readFile(file, 'utf8'), committed + JSON.stringify({path: relative('first.txt'), kind: 'file', state: 'removing'}) + '\n');
  const originalLstat = filesystem.lstat;
  const guarded = mock.method(filesystem, 'lstat', async (location: Parameters<typeof filesystem.lstat>[0]) => {
    assert.notEqual(String(location), temporary('first.txt'), 'Uncertain removals must not be inspected on resume');
    return originalLstat(location);
  });
  syncBuiltinESMExports();
  try {
    await assert.rejects(cleanup(fixture, session), /removing entries were skipped/);
  } finally {
    guarded.mock.restore();
    syncBuiltinESMExports();
  }
  assert.equal(await readFile(temporary('first.txt'), 'utf8'), 'new occupant after interrupted deletion');
  assert.equal(await exists(file), true);
  assert.equal(await exists(temporary('later.txt')), false);
  await assert.rejects(register(fixture, session, {path: 'first.txt', kind: 'file'}), /before creating/);
  await unlink(temporary('first.txt'));
  await register(fixture, session, {path: 'first.txt', kind: 'file'});
  await writeFile(temporary('first.txt'), 'explicit new lifecycle');
  await cleanup(fixture, session);
  assert.equal(await exists(temporary('first.txt')), false);

  await assertInterruptedRemovalIntent();
}

async function assertInterruptedRemovalIntent(): Promise<void> {
  const file = await initialize(fixture, session);
  await register(fixture, session, {path: 'intent.txt', kind: 'file'});
  await writeFile(temporary('intent.txt'), 'must survive uncommitted intent');
  const originalOpen = filesystem.open;
  const interrupted = mock.method(filesystem, 'open', async (...arguments_: Parameters<typeof filesystem.open>) => {
    const handle = await originalOpen(...arguments_);
    if (String(arguments_[0]) !== file || arguments_[1] !== 'a') return handle;
    const originalWrite = handle.writeFile.bind(handle);
    mock.method(handle, 'writeFile', async (data: Parameters<typeof handle.writeFile>[0]) => {
      await originalWrite(String(data).slice(0, 15));
      throw new Error('interrupted removal intent');
    });
    return handle;
  });
  syncBuiltinESMExports();
  try {
    await assert.rejects(cleanup(fixture, session), /state could not be committed/);
    assert.equal(await exists(temporary('intent.txt')), true);
  } finally {
    interrupted.mock.restore();
    syncBuiltinESMExports();
  }
  await initialize(fixture, session);
  assert.equal((await entryStates(file)).get(relative('intent.txt')), 'present');
  await writeFile(file, (await readFile(file, 'utf8')) + JSON.stringify({path: relative('intent.txt'), kind: 'file', state: 'removing'}) + '\n');
  await initialize(fixture, session);
  await assert.rejects(cleanup(fixture, session), /removing entries were skipped/);
  assert.equal(await readFile(temporary('intent.txt'), 'utf8'), 'must survive uncommitted intent');
  await unlink(temporary('intent.txt'));
  await register(fixture, session, {path: 'intent.txt', kind: 'file'});
  await cleanup(fixture, session);
}

async function assertConcurrentLockRecovery(exitedPid: number): Promise<void> {
  const file = await initialize(fixture, session);
  const lock = file + '.lock';
  await writeFile(lock, JSON.stringify({pid: exitedPid}));
  let announceRemoval!: () => void;
  let releaseRecovery!: () => void;
  const removed = new Promise<void>((resolve) => { announceRemoval = resolve; });
  const resumed = new Promise<void>((resolve) => { releaseRecovery = resolve; });
  const originalUnlink = filesystem.unlink;
  const originalOpen = filesystem.open;
  let paused = false;
  let openedDuringRecovery = false;
  const interceptedUnlink = mock.method(filesystem, 'unlink', async (location: Parameters<typeof filesystem.unlink>[0]) => {
    await originalUnlink(location);
    if (String(location) !== lock || paused) return;
    paused = true;
    announceRemoval();
    await resumed;
  });
  const interceptedOpen = mock.method(filesystem, 'open', async (...arguments_: Parameters<typeof filesystem.open>) => {
    if (String(arguments_[0]) === lock && paused) openedDuringRecovery = true;
    return originalOpen(...arguments_);
  });
  syncBuiltinESMExports();
  const first = recoverLock(fixture, session);
  await removed;
  const second = recoverLock(fixture, session).then(() => null, (error: unknown) => error);
  const acquisition = initialize(fixture, session);
  try {
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(openedDuringRecovery, false, 'New owners must honor the recovery gate');
    assert.equal(await exists(lock), false);
  } finally {
    paused = false;
    releaseRecovery();
    await Promise.all([first, second, acquisition]);
    interceptedUnlink.mock.restore();
    interceptedOpen.mock.restore();
    syncBuiltinESMExports();
  }
  assert.equal(await exists(lock), false);
  assert.equal(await exists(lock + '.gate'), false);
  await cleanup(fixture, session);
}
