import { readFile, readdir, rm, rmdir } from "node:fs/promises";
import path from "node:path";
import { branchExists, git, isClean, prView, revParse, worktreeRemove } from "./externals.ts";
import { findTask, flowRoot, requireState, reviewsRoot, reviewWindowPath, withLock } from "./state.ts";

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
          worktreeRemove(project, expected, true);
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
        if (name.startsWith(task.id + "-r") && /^T-\d+-r\d+\.(json|md)$/.test(name)) {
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
        stored.review = null;
        stored.stageReviews = {};
        stored.notes = "";
        stored.cleanupPending = false;
      });
    } catch (error) {
      await withLock(project, async (fresh) => {
        const stored = findTask(fresh, task.id);
        stored.cleanupPending = true;
        stored.notes = error instanceof Error ? error.message : String(error);
      });
      warnings.push(task.id + ": " + (error instanceof Error ? error.message : String(error)) + "; retry: azflow cleanup " + task.id);
    }
  }
  for (const directory of [reviewsRoot(project), path.join(flowRoot(project), "worktrees")]) {
    await rmdir(directory).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT" && error.code !== "ENOTEMPTY" && error.code !== "EEXIST") warnings.push(directory + ": " + error.message);
    });
  }
  return warnings;
}
