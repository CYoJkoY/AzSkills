import { readFile, readdir, rm, rmdir, stat } from "node:fs/promises";
import path from "node:path";
import { branchExists, git, isClean, prView, revParse, worktreeRemove } from "./externals.ts";
import { findTask, flowRoot, requireState, reviewsRoot, reviewWindowPath, withLock } from "./state.ts";

const ATOMIC_TEMP_STALE_MS = 30_000;

async function readDirectory(directory: string): Promise<string[]> {
  return readdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
}

async function directoryExists(directory: string): Promise<boolean> {
  return stat(directory).then(() => true).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return false;
    throw error;
  });
}

async function cleanAtomicTemps(project: string, stateLockHeld: boolean): Promise<string[]> {
  const root = flowRoot(project);
  const names = await readDirectory(root);
  const pending: string[] = [];
  const now = Date.now();
  for (const name of names) {
    const match = /^(state|goal)\.json\.[a-f0-9]{12}\.tmp$/.exec(name);
    if (match === null) continue;
    const target = path.join(root, name);
    const lock = path.join(root, match[1] + ".lock");
    const age = await stat(target).then((info) => now - info.mtimeMs);
    const lockPresent = match[1] === "state" && stateLockHeld ? false : await directoryExists(lock);
    if (age > ATOMIC_TEMP_STALE_MS && !lockPresent) {
      await rm(target).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
      });
    }
    if (await directoryExists(target)) pending.push(target);
  }
  return pending;
}

async function removeEmptyDirectory(directory: string): Promise<void> {
  await rmdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT" && error.code !== "ENOTEMPTY" && error.code !== "EEXIST") throw error;
  });
}

async function taskResiduals(project: string, taskId: string, retainedRounds: readonly number[]): Promise<string[]> {
  const root = flowRoot(project);
  const worktree = path.join(root, "worktrees", taskId);
  const existingWorktree = await directoryExists(worktree) ? [worktree] : [];
  const reports = await readDirectory(reviewsRoot(project));
  const taskReports = reports
    .filter((name) => name.startsWith(taskId + "-r") && /^T-\d+-r\d+\.(json|md)$/.test(name))
    .filter((name) => !retainedRounds.some((round) => name.startsWith(taskId + "-r" + String(round) + ".")))
    .map((name) => path.join(reviewsRoot(project), name));
  const window = await readFile(reviewWindowPath(project), "utf8")
    .then((text) => JSON.parse(text) as { taskId?: string })
    .catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
  const residuals = [...existingWorktree, ...taskReports];
  if (window?.taskId === taskId) residuals.push(reviewWindowPath(project));
  for (const directory of [reviewsRoot(project), path.join(root, "worktrees")]) {
    if (await directoryExists(directory) && await readDirectory(directory).then((names) => names.length === 0)) {
      residuals.push(directory);
    }
  }
  residuals.push(...await cleanAtomicTemps(project, false));
  return residuals;
}

export async function cleanupDelivery(project: string, id?: string, keepBranch = false): Promise<string[]> {
  const state = await requireState(project);
  if (id !== undefined) {
    const task = findTask(state, id);
    if (task.status !== "merged" && task.status !== "merged-issue-open") {
      throw new Error(task.id + " is not merged; delivery cleanup is unavailable");
    }
  }
  const warnings: string[] = [];
  const tasks = state.tasks.filter((task) =>
    (id === undefined ? task.cleanupPending !== false : task.id === id) &&
    (task.status === "merged" || task.status === "merged-issue-open"));
  for (const task of tasks) {
    try {
      if (task.pr === null) throw new Error("no merged pull request recorded");
      const pr = prView(project, task.pr);
      if (pr.state !== "MERGED") throw new Error("pull request is not merged");
      if (task.branch !== null && pr.headRefName !== task.branch) throw new Error("pull request belongs to another branch");
      if (task.worktree !== null) {
        const expected = path.resolve(flowRoot(project), "worktrees", task.id);
        if (path.resolve(task.worktree) !== expected) throw new Error("worktree is outside its task directory");
        const present = await readdir(path.dirname(expected)).then((names) => names.includes(task.id)).catch((error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return false;
          throw error;
        });
        if (present) {
          if (!isClean(task.worktree)) throw new Error("worktree has uncommitted files; stop writers and clean registered temporary artifacts first");
          worktreeRemove(project, expected);
        }
        await withLock(project, async (fresh) => { findTask(fresh, task.id).worktree = null; });
      }
      if (!keepBranch && task.branch !== null && task.branch !== state.config.base) {
        const remote = git(["ls-remote", "--heads", state.config.remote, "refs/heads/" + task.branch], { cwd: project });
        if (remote.status !== 0) throw new Error(remote.stderr.trim());
        const remoteHead = remote.stdout.trim().split(/\s+/)[0];
        if (remoteHead) {
          if (remoteHead !== pr.headRefOid) throw new Error("remote branch changed after merge; retained");
          const deleted = git(["push", "--force-with-lease=refs/heads/" + task.branch + ":" + remoteHead, state.config.remote, ":refs/heads/" + task.branch], { cwd: project });
          if (deleted.status !== 0) throw new Error(deleted.stderr.trim());
        }
        if (branchExists(project, task.branch)) {
          if (revParse(project, task.branch) !== pr.headRefOid) throw new Error("local branch changed after merge; retained");
          const deleted = git(["branch", "-D", "--", task.branch], { cwd: project });
          if (deleted.status !== 0) throw new Error(deleted.stderr.trim());
        }
      }
      const reports = await readdir(reviewsRoot(project)).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return [];
        throw error;
      });
      for (const name of reports) {
        if (name.startsWith(task.id + "-r") && /^T-\d+-r\d+\.(json|md)$/.test(name) && !(task.unpublishedReviewRounds ?? []).some((round) => name.startsWith(task.id + "-r" + String(round) + "."))) {
          await rm(path.join(reviewsRoot(project), name));
        }
      }
      await withLock(project, async (fresh) => {
        const stored = findTask(fresh, task.id);
        if (stored.status !== "merged" && stored.status !== "merged-issue-open") {
          throw new Error("task is no longer merged");
        }
        const window = await readFile(reviewWindowPath(project), "utf8").then((text) => JSON.parse(text) as { taskId?: string }).catch((error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return null;
          throw error;
        });
        if (window?.taskId === task.id) await rm(reviewWindowPath(project), { force: true });
        stored.worktree = null;
        if (!keepBranch) stored.branch = null;
        stored.lease = null;
        stored.cleanupPending = false;
        const temporaryFiles = await cleanAtomicTemps(project, true);
        if (temporaryFiles.length > 0) {
          throw new Error("atomic temporary files remain: " + temporaryFiles.join(", "));
        }
      });
      for (const directory of [reviewsRoot(project), path.join(flowRoot(project), "worktrees")]) {
        await removeEmptyDirectory(directory);
      }
      const residuals = await taskResiduals(project, task.id, task.unpublishedReviewRounds ?? []);
      if (residuals.length > 0) throw new Error("cleanup residue remains: " + residuals.join(", "));
    } catch (error) {
      await withLock(project, async (fresh) => {
        const stored = findTask(fresh, task.id);
        stored.cleanupPending = true;
        stored.notes = error instanceof Error ? error.message : String(error);
      });
      warnings.push(task.id + ": " + (error instanceof Error ? error.message : String(error)) + "; retry: azflow cleanup " + task.id);
    }
  }
  return warnings;
}
