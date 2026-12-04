#!/usr/bin/env node

import {appendFile, lstat, open, readFile, realpath, rmdir, unlink, writeFile} from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import {pathToFileURL} from 'node:url';

export type Entry = {path: string; kind: 'file' | 'directory'};
type Header = {version: 1; root: string; session: string};
type Manifest = {file: string; header: Header; entries: Entry[]};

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

async function targetPath(manifest: Manifest, entry: Entry): Promise<string> {
  const root = manifest.header.root;
  const target = path.resolve(root, entry.path);
  if (!entry.path.trim() || path.isAbsolute(entry.path) || !inside(root, target)) {
    throw new Error('Temporary paths must be relative and inside the task root: ' + entry.path);
  }
  if ([manifest.file, manifest.file + '.lock'].some((file) => path.relative(file, target) === '')) {
    throw new Error('The manifest and its lock cannot register themselves.');
  }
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

async function readManifest(file: string, header: Header): Promise<Manifest> {
  const info = await status(file);
  if (!info?.isFile() || info.isSymbolicLink()) throw new Error('The manifest must be a regular file: ' + file);
  const values: unknown[] = (await readFile(file, 'utf8')).trimEnd().split('\n').map((line) => JSON.parse(line));
  const first = values.shift();
  if (!record(first) || first.version !== 1 || first.root !== header.root || first.session !== header.session) {
    throw new Error('The manifest belongs to a different root or session: ' + file);
  }
  const entries = values.map((value): Entry => {
    if (!record(value) || typeof value.path !== 'string' || (value.kind !== 'file' && value.kind !== 'directory')) {
      throw new Error('Invalid temporary-file entry in ' + file);
    }
    return {path: value.path, kind: value.kind};
  });
  const manifest: Manifest = {file, header, entries};
  for (const entry of entries) await targetPath(manifest, entry);
  return manifest;
}

async function withManifest<T>(root: string, session: string, operation: (header: Header, file: string) => Promise<T>): Promise<T> {
  const canonical = await realpath(root);
  const file = manifestPath(canonical, session);
  const lock = file + '.lock';
  const handle = await open(lock, 'wx', 0o600).catch((error: unknown) => {
    if (code(error) === 'EEXIST') throw new Error('Temporary manifest is busy; retry after its owner finishes: ' + lock);
    throw error;
  });
  try {
    return await operation({version: 1, root: canonical, session}, file);
  } finally {
    await handle.close();
    await unlink(lock);
  }
}

export async function initialize(root: string, session: string): Promise<string> {
  return withManifest(root, session, async (header, file) => {
    if (await status(file)) await readManifest(file, header);
    else await writeFile(file, JSON.stringify(header) + '\n', {flag: 'wx', mode: 0o600});
    return file;
  });
}

export async function register(root: string, session: string, entry: Entry): Promise<void> {
  await withManifest(root, session, async (header, file) => {
    const manifest = await readManifest(file, header);
    const target = await targetPath(manifest, entry);
    if (await status(target)) throw new Error('Register a new temporary path before creating it: ' + entry.path);
    const previous = manifest.entries.find((item) => path.relative(path.resolve(header.root, item.path), target) === '');
    if (previous?.kind === entry.kind) return;
    if (previous) throw new Error('The temporary path is already registered with a different type: ' + entry.path);
    await appendFile(file, JSON.stringify({path: path.relative(header.root, target), kind: entry.kind}) + '\n');
  });
}

export async function cleanup(root: string, session: string): Promise<number> {
  return withManifest(root, session, async (header, file) => {
    if (!await status(file)) return 0;
    const manifest = await readManifest(file, header);
    const entries = [...manifest.entries].sort((first, second) => second.path.split(/[\\/]/).length - first.path.split(/[\\/]/).length);
    for (const entry of entries) {
      const target = await targetPath(manifest, entry);
      const info = await status(target);
      if (!info) continue;
      if (entry.kind === 'directory' ? !info.isDirectory() : !info.isFile()) {
        throw new Error('Temporary artifact type changed; manifest retained: ' + entry.path);
      }
      if (entry.kind === 'directory') await rmdir(target);
      else await unlink(target);
    }
    for (const entry of entries) {
      if (await status(await targetPath(manifest, entry))) throw new Error('Temporary artifact still exists: ' + entry.path);
    }
    await unlink(file);
    return entries.length;
  });
}

async function main(): Promise<void> {
  const [command, session, target, kind = 'file', ...extra] = process.argv.slice(2);
  if (!session || extra.length || (kind !== 'file' && kind !== 'directory')) {
    throw new Error('Usage: temp-manifest.ts init|clean <session> OR add <session> <relative-path> [file|directory]');
  }
  if (command === 'init' && !target) process.stdout.write(await initialize(process.cwd(), session) + '\n');
  else if (command === 'clean' && !target) process.stdout.write('Verified and removed ' + await cleanup(process.cwd(), session) + ' temporary entries.\n');
  else if (command === 'add' && target) await register(process.cwd(), session, {path: target, kind});
  else throw new Error('Expected init|clean <session> OR add <session> <relative-path> [file|directory].');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    process.stderr.write('Temporary manifest failed: ' + (error instanceof Error ? error.message : String(error)) + '\n');
    process.exitCode = 1;
  });
}
