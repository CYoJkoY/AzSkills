#!/usr/bin/env node

import {createHash} from 'node:crypto';
import {lstat, mkdir, open, readdir, readFile, realpath, rmdir, truncate, unlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import process from 'node:process';
import {pathToFileURL} from 'node:url';

export type Entry = {path: string; kind: 'file' | 'directory'};
type TrackedEntry = Entry & {state: 'present' | 'removing' | 'absent'};
type Header = {version: 1; root: string; session: string};
type Manifest = {file: string; header: Header; entries: TrackedEntry[]};
type Owner = {version: 1; root: string; session: string; parent: string | null};
const delay = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));
class JournalError extends Error {}

const messages = {
  stateCommitFailed: 'Temporary manifest state could not be committed: ',
  recoveryInspection: 'Temporary manifest is busy; recovery requires inspection: ',
  gateInspection: 'Temporary manifest lock arbitration requires inspection; stop all manifest users before repairing: ',
  gateReleaseFailed: 'Lock arbitration and release failed',
  interruptedRemoval: 'Interrupted temporary removal requires inspection; removing entries were skipped. Register the path again while absent to authorize a new cleanup: ',
  liveOwner: 'Temporary manifest is busy; the lock owner is still running; do not remove its lock.',
  cleanupCompleted: (count: number): string => 'Completed cleanup for ' + count + ' temporary entries.\n',
} as const;

function code(error: unknown): unknown {
  return error !== null && typeof error === 'object' && 'code' in error ? error.code : null;
}

async function status(file: string) {
  try {
    return await lstat(file);
  } catch (error) {
    if (code(error) === 'ENOENT') return null;
    throw error;
  }
}

function inside(root: string, file: string): boolean {
  const relative = path.relative(root, file);
  return relative !== '' && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

export function manifestPath(root: string, session: string): string {
  if (!session.trim() || Buffer.byteLength(session) > 120) throw new Error('A session id of 1-120 bytes is required.');
  return path.join(root, '.tmp_azskills-' + Buffer.from(session).toString('base64url') + '.jsonl');
}

function key(session: string): string {
  return createHash('sha256').update(session).digest('hex');
}

export function artifactPrefix(session: string): string {
  return '.tmp_azskills-work-' + key(session) + '-';
}

function ownerDirectory(): string {
  const directory = process.env.PLUGIN_DATA?.trim() || tmpdir();
  return path.join(directory, 'azskills-temp-manifest-owners');
}

function ownerPath(session: string, parent: string | null): string {
  return path.join(ownerDirectory(), (parent === null ? key(session) : key(parent) + '.child-' + key(session)) + '.json');
}

async function readOwner(file: string): Promise<Owner> {
  const info = await status(file);
  if (!info?.isFile() || info.isSymbolicLink()) throw new Error('Invalid session task-root record: ' + file);
  let owner: unknown;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      owner = JSON.parse(await readFile(file, 'utf8'));
      break;
    } catch (error) {
      if (!(error instanceof SyntaxError) || attempt === 39) throw error;
      await delay(25);
    }
  }
  if (!record(owner) || owner.version !== 1 || typeof owner.root !== 'string' || typeof owner.session !== 'string'
      || (owner.parent !== null && typeof owner.parent !== 'string')
      || owner.parent === owner.session || ownerPath(owner.session, owner.parent) !== file) {
    throw new Error('Invalid session task-root record: ' + file);
  }
  return owner as Owner;
}

export async function cleanupSession(root: string, session: string, parent: string | null = null): Promise<number> {
  let count = 0;
  const errors: unknown[] = [];
  const directory = ownerDirectory();
  const names = await readdir(directory);
  for (const name of names.filter((name) => name.startsWith(key(session) + '.child-') && name.endsWith('.json'))) {
    try {
      const child = await readOwner(path.join(directory, name));
      count += await cleanupSession(child.root, child.session, session);
    } catch (error) {
      errors.push(error);
    }
  }
  try {
    count += await cleanup(root, session);
  } catch (error) {
    errors.push(error);
  }
  if (errors.length) throw new AggregateError(errors, errors.map((error) => error instanceof Error ? error.message : String(error)).join('; '));
  const file = ownerPath(session, parent);
  if (await status(file)) {
    try {
      await unlink(file);
    } catch (error) {
      await initialize(root, session);
      throw error;
    }
  }
  return count;
}

async function findOwner(session: string): Promise<Owner | null> {
  const directory = ownerDirectory();
  if (!await status(directory)) return null;
  const names = (await readdir(directory)).filter((name) => name === key(session) + '.json' || name.endsWith('.child-' + key(session) + '.json'));
  if (names.length > 1) throw new Error('Ambiguous session task-root records for ' + session);
  return names.length ? readOwner(path.join(directory, names[0]!)) : null;
}

export async function taskOwner(root: string, session: string, parent: string | null = null): Promise<Owner> {
  manifestPath(root, session);
  if (session === parent) throw new Error('A session cannot own itself.');
  const existing = await findOwner(session);
  if (existing) {
    if (parent !== null && existing.parent !== parent) throw new Error('The child belongs to a different parent.');
    return existing;
  }
  const file = ownerPath(session, parent);
  const canonical = await realpath(root);
  await mkdir(path.dirname(file), {recursive: true, mode: 0o700});
  for (let attempt = 0; attempt < 40; attempt += 1) {
    let handle;
    try {
      handle = await open(file, 'wx', 0o600);
      const owner: Owner = {version: 1, root: canonical, session, parent};
      await handle.writeFile(JSON.stringify(owner));
      return owner;
    } catch (error) {
      if (code(error) !== 'EEXIST') throw error;
      try {
        return await readOwner(file);
      } catch (readError) {
        if (!(readError instanceof SyntaxError) || attempt === 39) throw readError;
        await delay(25);
      }
    } finally {
      await handle?.close();
    }
  }
  throw new Error('The session task-root record is unavailable: ' + file);
}

async function targetPath(manifest: Manifest, entry: Entry, inspectLinks = true): Promise<string> {
  const root = manifest.header.root;
  const target = path.resolve(root, entry.path);
  if (!entry.path.trim() || path.isAbsolute(entry.path) || !inside(root, target)) {
    throw new Error('Temporary paths must be relative and inside the task root: ' + entry.path);
  }
  if ([manifest.file, manifest.file + '.lock'].some((file) => path.relative(file, target) === '')) {
    throw new Error('The manifest and its lock cannot register themselves.');
  }
  if (!path.relative(root, target).split(path.sep)[0]!.startsWith(artifactPrefix(manifest.header.session))) {
    throw new Error('Temporary paths must use this session artifact prefix: ' + artifactPrefix(manifest.header.session));
  }
  if (!inspectLinks) return target;
  let component = root;
  for (const segment of path.relative(root, target).split(path.sep)) {
    component = path.join(component, segment);
    if ((await status(component))?.isSymbolicLink()) throw new Error('Symbolic links are not temporary artifacts: ' + entry.path);
  }
  return target;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function readManifest(file: string, header: Header, inspectLinks = true): Promise<Manifest> {
  const info = await status(file);
  if (!info?.isFile() || info.isSymbolicLink()) throw new Error('The manifest must be a regular file: ' + file);
  const text = await readFile(file, 'utf8');
  const end = text.lastIndexOf('\n') + 1;
  const values: unknown[] = text.slice(0, end).trimEnd().split('\n').map((line) => JSON.parse(line));
  const tail = text.slice(end);
  const last = parseTail(tail);
  if (last !== undefined) values.push(last);
  const first = values.shift();
  if (!record(first) || first.version !== 1 || first.root !== header.root || first.session !== header.session) {
    throw new Error('The manifest belongs to a different root or session: ' + file);
  }
  const entries = new Map<string, TrackedEntry>();
  const manifest: Manifest = {file, header, entries: []};
  for (const value of values) {
    if (!record(value) || typeof value.path !== 'string' || (value.kind !== 'file' && value.kind !== 'directory')
        || (value.state !== undefined && value.state !== 'present' && value.state !== 'removing' && value.state !== 'absent')) {
      throw new Error('Invalid temporary-file entry in ' + file);
    }
    const entry: TrackedEntry = {path: value.path, kind: value.kind, state: value.state ?? 'present'};
    const target = await targetPath(manifest, entry, false);
    const identity = process.platform === 'win32' ? target.toLowerCase() : target;
    const previous = entries.get(identity);
    if (previous && previous.kind !== entry.kind) throw new Error('The temporary path is already registered with a different type: ' + entry.path);
    entries.set(identity, entry);
  }
  manifest.entries = [...entries.values()];
  for (const entry of manifest.entries.filter((entry) => entry.state === 'present')) await targetPath(manifest, entry, inspectLinks);
  if (tail && last === undefined) await truncate(file, Buffer.byteLength(text.slice(0, end)));
  else if (tail) await appendText(file, '\n');
  return manifest;
}

function parseTail(text: string): unknown {
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}

async function appendText(file: string, text: string): Promise<void> {
  const handle = await open(file, 'a');
  try {
    await handle.writeFile(text);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function appendEntry(file: string, entry: TrackedEntry): Promise<void> {
  try {
    await appendText(file, JSON.stringify(entry) + '\n');
  } catch (error) {
    throw new JournalError(messages.stateCommitFailed + file, {cause: error});
  }
}

function manifestText(manifest: Manifest): string {
  return [manifest.header, ...manifest.entries].map((value) => JSON.stringify(value)).join('\n') + '\n';
}

async function recoverDeadLock(file: string): Promise<void> {
  try {
    await recoverLockFile(file);
  } catch (error) {
    if (code(error) !== 'ENOENT') throw new Error(messages.recoveryInspection + file + ': ' + (error instanceof Error ? error.message : String(error)), {cause: error});
  }
}

async function openLock(lock: string) {
  try {
    return await open(lock, 'wx', 0o600);
  } catch (error) {
    if (code(error) === 'EEXIST') return null;
    throw error;
  }
}

async function createLockGate(gate: string): Promise<boolean> {
  try {
    await mkdir(gate, {mode: 0o700});
    return true;
  } catch (error) {
    if (code(error) === 'EEXIST') return false;
    throw error;
  }
}

async function acquireLockGate(gate: string): Promise<void> {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    if (await createLockGate(gate)) return;
    await delay(25);
  }
  throw new Error(messages.gateInspection + gate);
}

async function releaseLockGate(gate: string, failure: unknown): Promise<void> {
  try {
    await rmdir(gate);
  } catch (error) {
    if (failure === undefined) throw error;
    throw new AggregateError([failure, error], messages.gateReleaseFailed, {cause: failure});
  }
}

async function withLockGate<T>(lock: string, operation: () => Promise<T>): Promise<T> {
  const gate = lock + '.gate';
  await acquireLockGate(gate);
  let failure: unknown;
  try {
    return await operation();
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    await releaseLockGate(gate, failure);
  }
}

async function acquireLock(lock: string) {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const acquired: {handle: Awaited<ReturnType<typeof openLock>>} = {handle: null};
    try {
      await withLockGate(lock, async () => {
        if (attempt === 199) await recoverDeadLock(lock);
        acquired.handle = await openLock(lock);
      });
    } catch (error) {
      await acquired.handle?.close();
      throw error;
    }
    if (acquired.handle) return acquired.handle;
    await delay(25);
  }
  throw new Error('Temporary manifest is busy; retry after its owner finishes: ' + lock);
}

async function releaseManifestLock(
  handle: Awaited<ReturnType<typeof open>>,
  lock: string,
  onReleaseFailure: (error: unknown) => Promise<unknown[]>,
): Promise<void> {
  try {
    await handle.close();
    await unlink(lock);
  } catch (error) {
    const errors = await onReleaseFailure(error);
    throw new AggregateError(errors, errors.map((item) => item instanceof Error ? item.message : String(item)).join('; '));
  }
}

async function withManifest<T>(root: string, session: string, operation: (header: Header, file: string) => Promise<T>, releaseFailure?: () => Promise<void>): Promise<T> {
  const canonical = await realpath(root);
  const file = manifestPath(canonical, session);
  const lock = file + '.lock';
  const handle = await acquireLock(lock);
  let failure: unknown;
  try {
    await handle.writeFile(JSON.stringify({pid: process.pid}));
    return await operation({version: 1, root: canonical, session}, file);
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    await releaseManifestLock(handle, lock, async (error) => {
      const errors = failure === undefined ? [error] : [failure, error];
      try {
        await releaseFailure?.();
      } catch (restoreError) {
        errors.push(restoreError);
      }
      return errors;
    });
  }
}

export async function initialize(root: string, session: string, create = true): Promise<string> {
  return withManifest(root, session, async (header, file) => {
    const info = await status(file);
    if (info) await resumeManifest(file, header);
    else if (create) await writeFile(file, JSON.stringify(header) + '\n', {flag: 'wx', mode: 0o600});
    return file;
  });
}

async function resumeManifest(file: string, header: Header): Promise<void> {
  const info = await status(file);
  if (!info?.isFile() || info.isSymbolicLink()) throw new Error('The manifest must be a regular file: ' + file);
  const text = await readFile(file, 'utf8');
  const initial = JSON.stringify(header) + '\n';
  if (!text.includes('\n') && initial.startsWith(text)) {
    await writeFile(file, initial);
    return;
  }
  await readManifest(file, header, false);
}

export async function register(root: string, session: string, entry: Entry): Promise<void> {
  await withManifest(root, session, async (header, file) => {
    if (!await status(file)) await writeFile(file, JSON.stringify(header) + '\n', {flag: 'wx', mode: 0o600});
    const manifest = await readManifest(file, header);
    const target = await targetPath(manifest, entry);
    const previous = manifest.entries.find((item) => path.relative(path.resolve(header.root, item.path), target) === '');
    if (previous && previous.kind !== entry.kind) throw new Error('The temporary path is already registered with a different type: ' + entry.path);
    if (previous?.state === 'present') return;
    if (await status(target)) throw new Error('Register a new temporary path before creating it: ' + entry.path);
    await appendEntry(file, {path: path.relative(header.root, target), kind: entry.kind, state: 'present'});
  });
}

async function cleanEntry(manifest: Manifest, entry: TrackedEntry): Promise<void> {
  const target = await targetPath(manifest, entry);
  const info = await status(target);
  if (info && (entry.kind === 'directory' ? !info.isDirectory() : !info.isFile())) {
    throw new Error('Temporary artifact type changed; manifest retained: ' + entry.path);
  }
  await appendEntry(manifest.file, {...entry, state: 'removing'});
  entry.state = 'removing';
  try {
    if (info && entry.kind === 'directory') await rmdir(target);
    if (info && entry.kind === 'file') await unlink(target);
  } catch (error) {
    if (['ENOTEMPTY', 'EEXIST', 'EACCES', 'EPERM', 'EBUSY'].includes(String(code(error)))) {
      await appendEntry(manifest.file, {...entry, state: 'present'});
      entry.state = 'present';
    }
    if (code(error) !== 'ENOENT') throw error;
  }
  if (await status(await targetPath(manifest, entry))) throw new Error('Temporary artifact still exists: ' + entry.path);
  await appendEntry(manifest.file, {...entry, state: 'absent'});
  entry.state = 'absent';
}

async function attemptCleanup(manifest: Manifest, entry: TrackedEntry): Promise<{error: unknown} | null> {
  try {
    await cleanEntry(manifest, entry);
    return null;
  } catch (error) {
    return {error};
  }
}

export async function cleanup(root: string, session: string): Promise<number> {
  let recovery: Manifest | undefined;
  return withManifest(root, session, async (header, file) => {
    if (!await status(file)) return 0;
    const manifest = await readManifest(file, header, false);
    recovery = manifest;
    const entries = manifest.entries.filter((entry) => entry.state === 'present').sort((first, second) => second.path.split(/[\\/]/).length - first.path.split(/[\\/]/).length);
    const errors: unknown[] = [];
    for (const entry of entries) {
      const failure = await attemptCleanup(manifest, entry);
      if (!failure) continue;
      errors.push(failure.error);
      if (failure.error instanceof JournalError) break;
    }
    if (manifest.entries.some((entry) => entry.state === 'removing')) {
      errors.push(new Error(messages.interruptedRemoval + file));
    }
    if (errors.length) throw new AggregateError(errors, errors.map((error) => error instanceof Error ? error.message : String(error)).join('; '));
    await unlink(file);
    return entries.length;
  }, async () => {
    if (recovery && !await status(recovery.file)) await writeFile(recovery.file, manifestText(recovery), {flag: 'wx', mode: 0o600});
  });
}

export async function recoverLock(root: string, session: string): Promise<void> {
  const file = manifestPath(await realpath(root), session) + '.lock';
  await withLockGate(file, () => recoverLockFile(file));
}

async function recoverLockFile(file: string): Promise<void> {
  if (!await status(file)) return;
  if ((await lstat(file)).isSymbolicLink()) throw new Error('The lock must be a regular file.');
  const text = await readFile(file, 'utf8');
  const owner: unknown = JSON.parse(text);
  if (!record(owner) || !Number.isSafeInteger(owner.pid) || Number(owner.pid) <= 0) throw new Error('The lock has no verifiable process owner; external inspection is required.');
  try {
    process.kill(Number(owner.pid), 0);
  } catch (error) {
    if (code(error) !== 'ESRCH') throw error;
    if (await readFile(file, 'utf8') !== text) throw new Error('The lock owner changed; retry recovery.');
    await unlink(file);
    return;
  }
  throw new Error(messages.liveOwner);
}

async function main(): Promise<void> {
  const [command, session, target, kind = 'file', ...extra] = process.argv.slice(2);
  if (!session || extra.length || (kind !== 'file' && kind !== 'directory')) {
    throw new Error('Usage: temp-manifest.ts init|inspect|clean|recover-lock <session> OR add <session> <relative-path> [file|directory]');
  }
  const owner = await taskOwner(process.cwd(), session);
  if (command === 'init' && !target) process.stdout.write(await initialize(owner.root, session) + '\n');
  else if (command === 'inspect' && !target) {
    const file = manifestPath(owner.root, session);
    const info = await status(file);
    if (!info?.isFile() || info.isSymbolicLink()) throw new Error('The manifest must be a regular file: ' + file);
    process.stdout.write(await readFile(file, 'utf8'));
  }
  else if (command === 'clean' && !target) process.stdout.write(messages.cleanupCompleted(await cleanupSession(owner.root, session, owner.parent)));
  else if (command === 'recover-lock' && !target) await recoverLock(owner.root, session);
  else if (command === 'add' && target) await register(owner.root, session, {path: target, kind});
  else throw new Error('Expected init|inspect|clean|recover-lock <session> OR add <session> <relative-path> [file|directory].');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    process.stderr.write('Temporary manifest failed: ' + (error instanceof Error ? error.message : String(error)) + '\n');
    process.exitCode = 1;
  });
}
