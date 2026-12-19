import { execFileSync } from "node:child_process";

export interface BranchCleanupIO {
  readonly git: (cwd: string, args: readonly string[]) => string;
  readonly gh: (cwd: string, args: readonly string[]) => string;
}

const io: BranchCleanupIO = {
  git: (cwd, args) => execFileSync("git", [...args], { cwd, encoding: "utf8", timeout: 30000, stdio: ["ignore", "pipe", "pipe"] }).trim(),
  gh: (cwd, args) => execFileSync("gh", [...args], { cwd, encoding: "utf8", timeout: 30000, stdio: ["ignore", "pipe", "pipe"] }).trim(),
};

interface MergedPullRequest {
  readonly headRefName: string;
  readonly baseRefName: string;
  readonly state: string;
  readonly headRepository?: { readonly nameWithOwner?: string } | null;
}

function branchIsCheckedOut(worktrees: string, branch: string): boolean {
  return worktrees.split(/\r?\n/).some((line) => line === "branch refs/heads/" + branch);
}

function mergedPullRequest(raw: string, branch: string, base: string, repository: string): boolean {
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value)) throw new Error("gh pr list returned an unexpected shape");
  return value.some((entry: MergedPullRequest) => entry !== null && typeof entry === "object"
    && entry.headRefName === branch && entry.baseRefName === base && entry.state === "MERGED"
    && entry.headRepository?.nameWithOwner?.toLowerCase() === repository.toLowerCase());
}

function githubRepository(remote: string): string {
  const match = /(?:github\.com[:/])([^/]+\/[^/]+?)(?:\.git)?$/i.exec(remote.trim());
  if (!match) throw new Error("origin is not a GitHub repository");
  return match[1]!;
}

function defaultBase(branch: string): string {
  const prefix = "origin/";
  if (!branch.startsWith(prefix) || branch.length === prefix.length) throw new Error("origin/HEAD does not name a remote branch");
  return branch.slice(prefix.length);
}

/** Reclaims only local branches whose merged PR and Git ancestry both agree. */
export async function reclaimMergedBranches(project: string, runtime: BranchCleanupIO = io): Promise<string[]> {
  const warnings: string[] = [];
  try {
    runtime.git(project, ["rev-parse", "--show-toplevel"]);
  } catch {
    return warnings;
  }
  try {
    runtime.git(project, ["remote", "prune", "origin"]);
  } catch (error) {
    warnings.push("Remote-tracking refs were not pruned: " + message(error));
  }

  try {
    if (runtime.git(project, ["status", "--porcelain"]) !== "") return warnings;
    const current = runtime.git(project, ["branch", "--show-current"]);
    const base = defaultBase(runtime.git(project, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]));
    const repository = githubRepository(runtime.git(project, ["remote", "get-url", "origin"]));
    const branches = runtime.git(project, ["for-each-ref", "--format=%(refname:short)", "refs/heads/"]).split(/\r?\n/).filter(Boolean);
    const worktrees = runtime.git(project, ["worktree", "list", "--porcelain"]);
    const candidates = runtime.git(project, ["branch", "--merged", "refs/remotes/origin/" + base, "--format=%(refname:short)"])
      .split(/\r?\n/).filter(Boolean);

    for (const branch of branches) {
      if (branch === current || branch === base || !candidates.includes(branch) || branchIsCheckedOut(worktrees, branch)) continue;
      try {
        const pullRequests = runtime.gh(project, ["pr", "list", "--state", "merged", "--head", branch, "--json", "headRefName,baseRefName,state,headRepository"]);
        if (!mergedPullRequest(pullRequests, branch, base, repository)) continue;
        runtime.git(project, ["branch", "-d", "--", branch]);
      } catch (error) {
        warnings.push("Local branch " + branch + " was kept: " + message(error));
      }
    }
  } catch (error) {
    warnings.push("Merged local branches were not reclaimed: " + message(error));
  }
  return warnings;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
