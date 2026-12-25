#!/usr/bin/env node

import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {lstat, mkdir, open, readdir, readFile, realpath, rmdir, truncate, unlink, writeFile} from 'node:fs/promises';
import {homedir, tmpdir} from 'node:os';
import path from 'node:path';
import process from 'node:process';
import {pathToFileURL} from 'node:url';

export type Entry = {path: string; kind: 'file' | 'directory'};
type TrackedEntry = Entry & {state: 'present' | 'removing' | 'absent'};
type Header = {version: 1; root: string; session: string};
type Manifest = {file: string; header: Header; entries: TrackedEntry[]};
type Owner = {version: 1; root: string; session: string; parent: string | null};
export type SweepOptions = {staleMs?: number; codexHome?: string | null; now?: number};
export type SweepReport = {cleaned: number; sessions: number; warnings: string[]};
export type OfflineOptions = {staleMs?: number; now?: number};
export type OfflineReport = {cleaned: number; sessions: number; kept: number; warnings: string[]};
type Settings = {
  staleMs: number;
  codexHome: string | null;
  now: number;
  index?: Promise<Map<string, string[]>>;
  mtimes: Map<string, Promise<number | null>>;
};
const delay = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));
class JournalError extends Error {}

/** A session without manifest writes or transcript activity for this long is treated as abandoned. */
const DEFAULT_STALE_MS = 2 * 60 * 60 * 1000;

const messages = {
  stateCommitFailed: 'Temporary manifest state could not be committed: ',
  recoveryInspection: 'Temporary manifest is busy; recovery requires inspection: ',
  gateInspection: 'Temporary manifest lock arbitration requires inspection; stop all manifest users before repairing: ',
  gateReleaseFailed: 'Lock arbitration and release failed',
  interruptedRemoval: 'Interrupted temporary removal requires inspection; removing entries were skipped. Register the path again while absent to authorize a new cleanup: ',
  liveOwner: 'Temporary manifest is busy; the lock owner is still running; do not remove its lock.',
  cleanupCompleted: (count: number): string => 'Completed cleanup for ' + count + ' temporary entries.\n',
  sweepCompleted: (report: SweepReport): string => 'Swept ' + report.cleaned + ' temporary entries from ' + report.sessions + ' abandoned sessions.\n',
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

function samePath(first: string, second: string): boolean {
  const left = path.resolve(first);
  const right = path.resolve(second);
  return process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;
}
function protectedTaskRoot(root: string): boolean {
  if ([path.parse(root).root, tmpdir(), homedir()].some((value) => samePath(root, value))) return true;
  const protectedTrees = [
    process.env.SystemRoot,
    process.env.WINDIR,
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.ProgramW6432,
    process.env.ProgramData,
    ...(process.platform !== 'win32' ? ['/etc', '/usr', '/bin', '/sbin', '/lib', '/lib64', '/boot', '/dev', '/proc', '/sys', '/System', '/Library', '/private/etc'] : []),
  ].filter((value): value is string => typeof value === 'string' && value.trim() !== '');
  return protectedTrees.some((value) => samePath(root, value) || inside(value, root));
}
async function canonicalTaskRoot(root: string): Promise<string> {
  const canonical = await realpath(root);
  const info = await status(canonical);
  if (!info?.isDirectory() || info.isSymbolicLink()) throw new Error('Temporary task root must be a regular directory: ' + root);
  if (protectedTaskRoot(canonical)) throw new Error('Temporary task root is protected and cannot be cleaned: ' + canonical);
  return canonical;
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

/*
 * Cross-session takeover.
 *
 * A crash, a network interruption, or a closed conversation can leave another
 * session's manifest (or its artifacts, after the manifest itself was lost)
 * behind in a task root. A new conversation must not ignore that garbage just
 * because it did not write the manifest itself. The sweep below reclaims only
 * paths belonging to sessions that show no activity for a while, and it keeps
 * every existing deletion guarantee: exact registered paths, no wildcard or
 * recursive removal, and recovery records on failure.
 */

async function scanRollouts(codexHome: string): Promise<Map<string, string[]>> {
  const index = new Map<string, string[]>();
  for (const folder of ['sessions', 'archived_sessions']) {
    const base = path.join(codexHome, folder);
    let names: string[];
    try {
      names = (await readdir(base, {recursive: true})) as string[];
    } catch {
      continue;
    }
    for (const name of names) {
      const match = /(?:^|[\\/])rollout-[^\\/]*-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/.exec(name);
      if (!match) continue;
      const files = index.get(match[1]!) ?? [];
      files.push(path.join(base, name));
      index.set(match[1]!, files);
    }
  }
  return index;
}

async function rolloutMtime(session: string, settings: Settings): Promise<number | null> {
  if (settings.codexHome === null) return null;
  let pending = settings.mtimes.get(session);
  if (!pending) {
    pending = (async () => {
      settings.index ??= scanRollouts(settings.codexHome!);
      const files = (await settings.index).get(session);
      if (!files) return null;
      let latest = 0;
      for (const file of files) {
        const info = await status(file);
        if (info?.isFile()) latest = Math.max(latest, info.mtimeMs);
      }
      return latest || null;
    })();
    settings.mtimes.set(session, pending);
  }
  return pending;
}

/** True when a manifest operation is in progress; false only for a provably dead owner. */
async function lockIsLive(lock: string): Promise<boolean | null> {
  const info = await status(lock);
  if (!info) return null;
  if (!info.isFile() || info.isSymbolicLink()) return true;
  try {
    const owner: unknown = JSON.parse(await readFile(lock, 'utf8'));
    if (!record(owner) || !Number.isSafeInteger(owner.pid) || Number(owner.pid) <= 0) return true;
    try {
      process.kill(Number(owner.pid), 0);
      return true;
    } catch (error) {
      return code(error) === 'ESRCH' ? false : true;
    }
  } catch {
    return true;
  }
}

async function newestArtifact(root: string, session: string): Promise<number> {
  const prefix = artifactPrefix(session);
  let latest = 0;
  for (const name of await readdir(root)) {
    if (!name.startsWith(prefix)) continue;
    const info = await status(path.join(root, name));
    if (info) latest = Math.max(latest, info.mtimeMs);
  }
  return latest;
}

/**
 * Latest evidence that the session is still in use: its transcript, then its
 * manifest, then the artifacts themselves when the manifest is already gone.
 */
async function lastActivity(root: string, session: string, file: string, settings: Settings): Promise<number> {
  const rollout = await rolloutMtime(session, settings);
  if (rollout !== null) return rollout;
  return manifestOrArtifact(root, session, file);
}

async function manifestOrArtifact(root: string, session: string, file: string): Promise<number> {
  const manifest = await status(file);
  if (manifest) return manifest.mtimeMs;
  return newestArtifact(root, session);
}

async function sessionIsLive(root: string, session: string, file: string, settings: Settings): Promise<boolean> {
  if (await lockIsLive(file + '.lock') === true) return true;
  return settings.now - await lastActivity(root, session, file, settings) <= settings.staleMs;
}

async function manifestHeader(file: string): Promise<Header | null> {
  const info = await status(file);
  if (!info?.isFile() || info.isSymbolicLink()) return null;
  const text = await readFile(file, 'utf8');
  const end = text.indexOf('\n');
  try {
    const value: unknown = JSON.parse(end === -1 ? text : text.slice(0, end));
    if (record(value) && value.version === 1 && typeof value.root === 'string' && typeof value.session === 'string') {
      return value as Header;
    }
  } catch {
    return null;
  }
  return null;
}

function sessionTree(current: string, owners: Map<string, Owner>): Set<string> {
  const tree = new Set([current]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const owner of owners.values()) {
      if (owner.parent !== null && tree.has(owner.parent) && !tree.has(owner.session)) {
        tree.add(owner.session);
        changed = true;
      }
    }
  }
  return tree;
}

async function readOwners(warnings: string[]): Promise<Map<string, {owner: Owner; file: string}>> {
  const owners = new Map<string, {owner: Owner; file: string}>();
  const directory = ownerDirectory();
  if (!await status(directory)) return owners;
  for (const name of await readdir(directory)) {
    if (!name.endsWith('.json')) continue;
    const file = path.join(directory, name);
    try {
      const owner = await readOwner(file);
      owners.set(owner.session, {owner, file});
    } catch (error) {
      warnings.push('Unreadable session task-root record kept for inspection: ' + file + ': ' + (error instanceof Error ? error.message : String(error)));
    }
  }
  return owners;
}

/** Reclaims an abandoned session's leftover artifacts when its manifest is already lost. */
async function sweepOrphans(root: string, session: string, report: SweepReport): Promise<number> {
  const prefix = artifactPrefix(session);
  let remaining = 0;
  for (const name of await readdir(root)) {
    if (!name.startsWith(prefix)) continue;
    const target = path.join(root, name);
    const info = await status(target);
    if (!info) continue;
    if (info.isSymbolicLink()) {
      remaining += 1;
      report.warnings.push('Symbolic link is not a temporary artifact and was kept: ' + target);
      continue;
    }
    const failure = await removeOrphan(target, info);
    if (failure === null) {
      report.cleaned += 1;
      continue;
    }
    remaining += 1;
    report.warnings.push(failure);
  }
  return remaining;
}

/**
 * Reclaims one orphan whose session prefix is exact. A directory is removed
 * only when it is verified empty: a manifest was lost, so nothing inside it is
 * registered and its contents cannot be proven disposable.
 */
async function removeOrphan(target: string, info: Awaited<ReturnType<typeof status>> & {}): Promise<string | null> {
  if (!info.isDirectory() && !info.isFile()) return 'Unsupported temporary artifact type was kept: ' + target;
  if (info.isDirectory() && (await readdir(target)).length > 0) {
    return 'Non-empty temporary directory was kept because its contents are unregistered: ' + target;
  }
  try {
    if (info.isDirectory()) await rmdir(target);
    else await unlink(target);
    return null;
  } catch (error) {
    return 'Leftover temporary path could not be removed: ' + target + ': ' + (error instanceof Error ? error.message : String(error));
  }
}

/**
 * Cleans manifests and orphaned artifacts left in `root` by sessions other
 * than `current` and its own subtree once they have been inactive long enough.
 * Active sessions, including ones merely open in another window, are skipped
 * while their transcript keeps changing.
 */
export async function sweepAbandoned(root: string, current: string, options: SweepOptions = {}): Promise<SweepReport> {
  manifestPath(root, current);
  const canonical = await canonicalTaskRoot(root);
  const settings: Settings = {
    staleMs: options.staleMs ?? DEFAULT_STALE_MS,
    codexHome: options.codexHome === undefined ? (process.env.CODEX_HOME?.trim() || null) : options.codexHome,
    now: options.now ?? Date.now(),
    mtimes: new Map(),
  };
  const report: SweepReport = {cleaned: 0, sessions: 0, warnings: []};
  const owners = await readOwners(report.warnings);
  const tree = sessionTree(current, new Map([...owners].map(([session, value]) => [session, value.owner])));
  const candidates = new Map<string, {owner: Owner; file: string} | null>();
  for (const name of await readdir(canonical)) {
    if (!name.startsWith('.tmp_azskills-') || !name.endsWith('.jsonl')) continue;
    const file = path.join(canonical, name);
    const header = await manifestHeader(file);
    if (!header || !samePath(header.root, canonical) || !samePath(manifestPath(canonical, header.session), file)) {
      report.warnings.push('Temporary manifest does not belong to this task root and was kept for inspection: ' + file);
      continue;
    }
    const owner = owners.get(header.session);
    candidates.set(header.session, owner && samePath(owner.owner.root, canonical) ? owner : null);
  }
  for (const [session, value] of owners) {
    if (samePath(value.owner.root, canonical) && !candidates.has(session)) candidates.set(session, value);
  }
  for (const [session, value] of candidates) {
    if (tree.has(session)) continue;
    const file = manifestPath(canonical, session);
    if (await sessionIsLive(canonical, session, file, settings)) continue;
    try {
      if (await status(file)) {
        report.cleaned += await cleanup(canonical, session);
        report.sessions += 1;
      } else {
        const before = report.cleaned;
        const orphans = await sweepOrphans(canonical, session, report);
        if (orphans > 0) continue;
        if (report.cleaned > before) report.sessions += 1;
      }
      if (value) await unlink(value.file).catch((error: unknown) => {
        report.warnings.push('Session task-root record could not be removed: ' + value.file + ': ' + (error instanceof Error ? error.message : String(error)));
      });
    } catch (error) {
      report.warnings.push('Leftover temporary manifest kept for inspection: ' + file + ': ' + (error instanceof Error ? error.message : String(error)));
    }
  }
  return report;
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
  const file = ownerPath(session, parent);
  let retainOwner = false;
  try {
    const canonical = await canonicalTaskRoot(root);
    retainOwner = Boolean(await status(file) && !await status(manifestPath(canonical, session)) && await newestArtifact(canonical, session));
    if (!retainOwner) count += await cleanup(canonical, session);
  } catch (error) {
    errors.push(error);
  }
  if (errors.length) throw new AggregateError(errors, errors.map((error) => error instanceof Error ? error.message : String(error)).join('; '));
  if (!retainOwner && await status(file)) {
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
  const canonical = await canonicalTaskRoot(root);
  const verify = (existing: Owner): Owner => {
    if (parent !== null && existing.parent !== parent) throw new Error('The child belongs to a different parent.');
    if (!samePath(existing.root, canonical) && !inside(existing.root, canonical)) {
      throw new Error('The session task-root record does not own this path: ' + root);
    }
    return existing;
  };
  const existing = await findOwner(session);
  if (existing) return verify(existing);
  const file = ownerPath(session, parent);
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
        return verify(await readOwner(file));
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
  const canonical = await canonicalTaskRoot(root);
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
  await taskOwner(root, session);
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
  await taskOwner(root, session);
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
  const file = manifestPath(await canonicalTaskRoot(root), session) + '.lock';
  await withLockGate(file, () => recoverLockFile(file));
}

export async function sweep(root: string, session: string, options: SweepOptions = {}): Promise<SweepReport> {
  return sweepAbandoned(await taskOwner(root, session).then((owner) => owner.root), session, options);
}

/**
 * Finds task roots that hold leftover temporary state from earlier sessions:
 * owner records, manifests, and artifacts whose exact prefix belongs to a
 * recorded session. The project and its canonical descendants are eligible.
 */
export async function offlineRoots(project: string, options: {staleMs?: number; now?: number} = {}): Promise<string[]> {
  const canonical = await canonicalTaskRoot(project);
  const roots = new Set<string>([canonical]);
  const now = options.now ?? Date.now();
  const staleMs = options.staleMs ?? DEFAULT_STALE_MS;
  for (const value of (await readOwners([])).values()) {
    let ownerRoot: string;
    try {
      ownerRoot = await canonicalTaskRoot(value.owner.root);
    } catch {
      continue;
    }
    if (!samePath(ownerRoot, canonical) && !inside(canonical, ownerRoot)) continue;
    const info = await status(value.file);
    if (info && now - info.mtimeMs <= staleMs) continue;
    roots.add(ownerRoot);
  }
  return [...roots];
}

export async function removeIgnored(root: string, relative: string): Promise<boolean> {
  const canonical = await canonicalTaskRoot(root);
  const target = path.resolve(canonical, relative);
  const windows = process.platform === 'win32';
  const segments = (windows ? relative.split(/[\\/]/) : relative.split('/')).filter((segment) => segment && segment !== '.');
  if (!relative.trim() || path.isAbsolute(relative) || relative.includes('\0') || !inside(canonical, target)
    || segments.some((segment) => segment === '..' || (windows && /:|[. ]$/.test(segment)))) {
    throw new Error('Ignored cleanup requires an exact relative path inside the task root: ' + relative);
  }
  let component = canonical;
  for (const segment of path.relative(canonical, target).split(path.sep)) {
    const name = segment.toLowerCase();
    if (name === '.git' || name === '.gitignore' || name.startsWith('.tmp_azskills-')) {
      throw new Error('Ignored cleanup does not remove Git or session lifecycle paths: ' + relative);
    }
    component = path.join(component, segment);
    const info = await status(component);
    if (!info) return false;
    if (info.isSymbolicLink()) throw new Error('Ignored cleanup does not follow symbolic links or junctions: ' + relative);
    if (protectedTaskRoot(component) || (info.isDirectory() && await status(path.join(component, '.git')))) {
      throw new Error('Ignored cleanup does not enter protected paths or nested repositories: ' + relative);
    }
  }
  const resolved = await realpath(target);
  if (!samePath(resolved, target)) throw new Error('Ignored cleanup requires the canonical path: ' + relative);
  const info = await status(resolved);
  if (!info) return false;
  if (!info.isFile() && !info.isDirectory()) throw new Error('Ignored cleanup accepts only ordinary files and empty directories: ' + relative);
  const gitPath = './' + path.relative(canonical, resolved).split(path.sep).join('/');
  const ignorePath = gitPath + (info.isDirectory() ? '/' : '');
  const gitOptions = {cwd: canonical, stdio: 'pipe' as const, timeout: 5_000};
  let match: string;
  let tracked: Buffer;
  try {
    match = execFileSync('git', ['check-ignore', '--verbose', '-z', '--stdin'], {
      ...gitOptions,
      input: ignorePath + '\0',
      encoding: 'utf8',
    });
    tracked = execFileSync('git', ['ls-files', '--cached', '-z', '--', (windows ? ':(literal,icase)' : ':(literal)') + gitPath], gitOptions);
  } catch {
    throw new Error('Git did not confirm an ignored, untracked path: ' + relative);
  }
  const [source, , pattern, matched] = match.split('\0');
  if (tracked.length || !source || path.isAbsolute(source) || path.basename(source) !== '.gitignore' || !pattern || pattern.startsWith('!') || matched !== ignorePath) {
    throw new Error('Ignored cleanup requires an untracked path with a repository .gitignore match: ' + relative);
  }
  if (info.isDirectory()) await rmdir(resolved);
  else await unlink(resolved);
  return true;
}

/**
 * Cleans leftovers without reading session transcripts, for a delivery gate:
 * a manifest is cleaned by its registered exact paths; a lost manifest is
 * reclaimed only when artifacts carry that session's exact prefix, are older
 * than the stale window, and (for directories) are verified empty. Anything
 * else is kept and reported.
 */
export async function cleanupOffline(root: string, current: string, options: OfflineOptions = {}): Promise<OfflineReport> {
  const canonical = await canonicalTaskRoot(root);
  manifestPath(canonical, current);
  const now = options.now ?? Date.now();
  const staleMs = options.staleMs ?? DEFAULT_STALE_MS;
  const report: OfflineReport = {cleaned: 0, sessions: 0, kept: 0, warnings: []};
  const owners = await readOwners(report.warnings);
  const tree = sessionTree(current, new Map([...owners].map(([session, value]) => [session, value.owner])));
  const candidates = new Map<string, {owner: Owner; file: string} | null>();
  for (const name of await readdir(canonical)) {
    if (!name.startsWith('.tmp_azskills-') || !name.endsWith('.jsonl')) continue;
    const file = path.join(canonical, name);
    const header = await manifestHeader(file);
    if (!header || !samePath(header.root, canonical) || !samePath(manifestPath(canonical, header.session), file)) {
      report.warnings.push('Temporary manifest does not belong to this task root and was kept for inspection: ' + file);
      continue;
    }
    const owner = owners.get(header.session);
    candidates.set(header.session, owner && samePath(owner.owner.root, canonical) ? owner : null);
  }
  for (const [session, value] of owners) {
    if (samePath(value.owner.root, canonical) && !candidates.has(session)) candidates.set(session, value);
  }
  for (const [session, value] of candidates) {
    if (tree.has(session)) continue;
    const file = manifestPath(canonical, session);
    if (await lockIsLive(file + '.lock') === true) {
      report.kept += 1;
      continue;
    }
    const activity = await manifestOrArtifact(canonical, session, file);
    if (now - activity <= staleMs) {
      report.kept += 1;
      continue;
    }
    try {
      if (await status(file)) {
        report.cleaned += await cleanup(canonical, session);
        report.sessions += 1;
      } else {
        const progress: SweepReport = {cleaned: 0, sessions: 0, warnings: report.warnings};
        const remaining = await sweepOrphans(canonical, session, progress);
        report.cleaned += progress.cleaned;
        if (remaining > 0) {
          report.kept += remaining;
          continue;
        }
        if (progress.cleaned > 0) report.sessions += 1;
      }
      if (value) await unlink(value.file).catch((error: unknown) => {
        report.warnings.push('Session task-root record could not be removed: ' + value.file + ': ' + (error instanceof Error ? error.message : String(error)));
      });
    } catch (error) {
      report.warnings.push('Leftover temporary manifest kept for inspection: ' + file + ': ' + (error instanceof Error ? error.message : String(error)));
    }
  }
  return report;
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
  const [command, session, target, kind, ...extra] = process.argv.slice(2);
  if (!session || extra.length || (kind !== undefined && (command !== 'add' || (kind !== 'file' && kind !== 'directory')))) {
    throw new Error('Usage: temp-manifest.ts init|inspect|clean|recover-lock|sweep|offline-clean <session> OR add <session> <relative-path> [file|directory] OR remove-ignored <session> <relative-path>');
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
  else if (command === 'sweep' && !target) {
    const report = await sweepAbandoned(owner.root, session);
    for (const warning of report.warnings) process.stderr.write('Temporary sweep warning: ' + warning + '\n');
    process.stdout.write(messages.sweepCompleted(report));
  }
  else if (command === 'offline-clean' && !target) {
    let total = 0;
    for (const root of await offlineRoots(owner.root)) {
      const report = await cleanupOffline(root, session);
      total += report.cleaned;
      for (const warning of report.warnings) process.stderr.write('Temporary sweep warning: ' + warning + '\n');
    }
    process.stdout.write('Offline temporary cleanup completed for ' + total + ' entries.\n');
  }
  else if (command === 'add' && target) await register(owner.root, session, {path: target, kind: kind === 'directory' ? 'directory' : 'file'});
  else if (command === 'remove-ignored' && target) {
    const removed = await removeIgnored(owner.root, target);
    process.stdout.write(removed ? 'Removed the selected ignored path.\n' : 'The selected path is already absent.\n');
  }
  else throw new Error('Expected a known cleanup command with its required arguments.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    process.stderr.write('Temporary manifest failed: ' + (error instanceof Error ? error.message : String(error)) + '\n');
    process.exitCode = 1;
  });
}
