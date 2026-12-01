/*
 * Git observation for hosts that cannot run `git`.
 *
 * The guards need two facts about a checkout: which branch it is on, and which
 * commit that branch points at. The Codex hooks learn them by running
 * `git rev-parse` in a child process, which a host running in-process cannot do
 * at all. Every fact both commands report is already on disk, so this module
 * reads the repository files directly and answers with the same strings.
 *
 * The behaviour matches `git rev-parse --abbrev-ref HEAD` and
 * `git rev-parse HEAD` on both a normal checkout and a linked worktree:
 *
 *  - `HEAD` holds either `ref: refs/heads/<name>` or, when detached, the commit
 *    itself. `--abbrev-ref` prints the short name for the first and the literal
 *    `HEAD` for the second, so a detached head is reported as `HEAD` and not as
 *    "no branch": the guards compare the answer against the base branch, and a
 *    null would silently lift the base-branch rules.
 *  - A linked worktree has a `.git` *file* naming the directory that holds its
 *    `HEAD`, and that directory names the shared one in `commondir`. Ordinary
 *    refs and `packed-refs` live in the shared directory; `HEAD` and refs that
 *    are private to the worktree live in the worktree's own directory.
 *
 * It holds no child process, no stdout, no `process` access, and no exit code.
 * Every read is defensive: a missing `.git`, an unreadable file, CRLF endings,
 * `packed-refs` comments and `^`-peeled lines all degrade to `null` instead of
 * throwing, because a guard failure must never block unrelated work.
 */

import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

/** A commit id as `git rev-parse HEAD` prints it: SHA-1, or SHA-256 in a v2 repository. */
const COMMIT = /^[0-9a-f]{40}$|^[0-9a-f]{64}$/;

/** The two directories that make up a repository, from the point of view of one checkout. */
interface GitDirectories {
  /** Holds this checkout's `HEAD` and any ref private to the worktree. */
  readonly gitDir: string;
  /** Holds the ordinary refs and `packed-refs`. Equal to `gitDir` outside a worktree. */
  readonly commonDir: string;
}

/** `HEAD` plus the directories a detached head still needs for nothing else. */
type Head = ({ readonly kind: 'ref'; readonly ref: string } | { readonly kind: 'commit'; readonly sha: string }) & {
  readonly dirs: GitDirectories;
};

/** File contents with line endings normalised, or null when the file cannot be read. */
async function readText(file: string): Promise<string | null> {
  try {
    return (await readFile(file, 'utf8')).replace(/\r\n?/g, '\n');
  } catch {
    return null;
  }
}

/** The non-empty lines of a file, trimmed; empty when it cannot be read. */
function lines(text: string | null): string[] {
  if (text === null) return [];
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/**
 * The `git` directory entry that governs `start`, found the way git finds it:
 * in `start` itself or in the nearest ancestor that has one, so a checkout's
 * subdirectory reports the branch of the checkout. Null when `start` is not a
 * readable directory or no ancestor is a checkout.
 */
async function findDotGit(start: string): Promise<{ readonly entry: string; readonly isDirectory: boolean } | null> {
  if (start === '') return null;
  let current = path.resolve(start);
  const first = await stat(current).catch(() => null);
  if (first === null || !first.isDirectory()) return null;
  for (;;) {
    const entry = path.join(current, '.git');
    const info = await stat(entry).catch(() => null);
    if (info !== null) return { entry, isDirectory: info.isDirectory() };
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

/**
 * The git directories that govern `dir`, or null when `dir` is not inside a
 * checkout. `.git` is a directory in an ordinary checkout and a file naming the
 * real directory in a linked worktree, so both shapes are followed.
 */
async function gitDirectories(dir: string): Promise<GitDirectories | null> {
  const found = await findDotGit(dir);
  if (found === null) return null;
  const dotGit = found.entry;
  if (found.isDirectory) return { gitDir: dotGit, commonDir: dotGit };

  const gitdirLine = lines(await readText(dotGit)).find((line) => line.toLowerCase().startsWith('gitdir:'));
  if (gitdirLine === undefined) return null;
  const target = gitdirLine.slice(gitdirLine.indexOf(':') + 1).trim();
  if (target === '') return null;
  // The `gitdir:` line is relative to the directory that holds the `.git` file.
  const gitDir = path.isAbsolute(target)
    ? path.normalize(target)
    : path.resolve(path.dirname(dotGit), target);

  // A worktree's own directory points at the shared one; without the file (a
  // normal checkout, or a bare layout) the two directories are the same.
  const common = lines(await readText(path.join(gitDir, 'commondir')))[0];
  const commonDir =
    common === undefined ? gitDir : path.isAbsolute(common) ? path.normalize(common) : path.resolve(gitDir, common);
  return { gitDir, commonDir };
}

/** `HEAD` parsed, or null when it is missing or holds something unexpected. */
async function readHead(dir: string): Promise<Head | null> {
  const dirs = await gitDirectories(dir);
  if (dirs === null) return null;
  const value = lines(await readText(path.join(dirs.gitDir, 'HEAD')))[0];
  if (value === undefined) return null;
  if (value.startsWith('ref:')) {
    const ref = value.slice('ref:'.length).trim();
    return ref === '' ? null : { kind: 'ref', ref, dirs };
  }
  const sha = value.toLowerCase();
  return COMMIT.test(sha) ? { kind: 'commit', sha, dirs } : null;
}

/**
 * The short name `--abbrev-ref` prints for a full ref name. Local branches lose
 * `refs/heads/`; anything else keeps its readable tail.
 */
function shortRef(ref: string): string {
  if (ref.startsWith('refs/heads/')) return ref.slice('refs/heads/'.length);
  return ref.replace(/^refs\//, '');
}

/** Resolves `ref` through its loose file, then `packed-refs`. */
async function readRef(dirs: GitDirectories, ref: string, depth = 0): Promise<string | null> {
  if (depth > 4) return null;
  for (const root of [dirs.gitDir, dirs.commonDir]) {
    const value = lines(await readText(path.join(root, ...ref.split('/'))))[0];
    if (value === undefined) continue;
    // A symbolic ref inside the ref tree is followed once more, as git does.
    if (value.startsWith('ref:')) return readRef(dirs, value.slice('ref:'.length).trim(), depth + 1);
    const sha = value.toLowerCase();
    return COMMIT.test(sha) ? sha : null;
  }
  for (const root of [dirs.commonDir, dirs.gitDir]) {
    const packed = await readText(path.join(root, 'packed-refs'));
    if (packed === null) continue;
    for (const line of lines(packed)) {
      // Comments start with `#`; `^<sha>` describes the tag object before it
      // and names no ref of its own.
      if (line.startsWith('#') || line.startsWith('^')) continue;
      const [sha = '', name = ''] = line.split(/\s+/);
      if (name !== ref) continue;
      return COMMIT.test(sha.toLowerCase()) ? sha.toLowerCase() : null;
    }
  }
  return null;
}

/**
 * The current branch of the checkout at `dir`, named as
 * `git rev-parse --abbrev-ref HEAD` names it, or null when `dir` is not a
 * checkout. A detached head answers `HEAD`, exactly as git does.
 */
export async function currentBranch(dir: string): Promise<string | null> {
  const head = await readHead(dir);
  if (head === null) return null;
  if (head.kind === 'commit') return 'HEAD';
  // `--abbrev-ref` resolves HEAD through its ref and fails on an unborn branch,
  // which is why the host reports no branch rather than a name git cannot use.
  return (await readRef(head.dirs, head.ref)) === null ? null : shortRef(head.ref);
}

/**
 * The commit the checkout at `dir` has checked out, named as
 * `git rev-parse HEAD` names it, or null outside a repository, on an unborn
 * branch, and on any read failure.
 */
export async function currentHead(dir: string): Promise<string | null> {
  const head = await readHead(dir);
  if (head === null) return null;
  return head.kind === 'commit' ? head.sha : readRef(head.dirs, head.ref);
}

/**
 * A synchronous branch lookup for the guard's `branchFor` callback, which is
 * called while a decision is being made and therefore cannot await.
 *
 * The Codex hook answers it synchronously, because it asks `git` in a child
 * process and waits for the answer. A host that cannot start a process passes
 * every directory the command can redirect git into -- the `-C <dir>` and
 * `cd <dir> &&` targets, which the caller already extracts from the command with
 * the same pure helpers the guard used -- and the lookup answers from those
 * resolved branches. A directory nobody asked about is reported as unknown
 * rather than guessed at.
 */
export type BranchLookup = (dir: string | null) => string | null;

/** Resolves the redirected git targets, so the guard can judge them by their own branch. */
export async function branchForPath(
  project: string,
  cwd: string,
  branch: string | null,
  targets: readonly (string | null)[] = [],
): Promise<BranchLookup> {
  const own = path.resolve(cwd);
  // Relative targets resolve against the project, exactly as the Codex shell
  // resolves them, and each directory is read once per call.
  const absolute = (dir: string): string =>
    path.isAbsolute(dir) ? path.normalize(dir) : path.resolve(project, dir);
  const cache = new Map<string, string | null>();
  for (const target of targets) {
    if (target === null) continue;
    const dir = absolute(target);
    if (dir === own || cache.has(dir)) continue;
    cache.set(dir, await currentBranch(dir));
  }
  return (dir: string | null): string | null => {
    if (dir === null) return branch;
    const resolved = absolute(dir);
    if (resolved === own) return branch;
    return cache.get(resolved) ?? null;
  };
}