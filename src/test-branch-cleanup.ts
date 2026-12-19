import assert from "node:assert/strict";
import { reclaimMergedBranches, type BranchCleanupIO } from "../plugins/codex-plugin/taste/hooks/branch-cleanup.ts";

interface Fixture {
  readonly base: string;
  readonly branches: string[];
  readonly merged: string[];
  readonly checkedOut: string[];
  readonly pullRequests: Map<string, string>;
  readonly removed: string[];
  readonly commands: string[][];
  dirty: boolean;
}

function fake(fixture: Fixture): BranchCleanupIO {
  return {
    git: (_cwd, args) => {
      fixture.commands.push(["git", ...args]);
      const command = args.join(" ");
      if (args[0] === "rev-parse") return "C:/repo";
      if (command === "remote prune origin") return "";
      if (command === "remote get-url origin") return "https://github.com/CYoJkoY/AzSkills.git";
      if (command === "status --porcelain") return fixture.dirty ? " M file" : "";
      if (command === "branch --show-current") return "main";
      if (command === "symbolic-ref --quiet --short refs/remotes/origin/HEAD") return "origin/" + fixture.base;
      if (command === "for-each-ref --format=%(refname:short) refs/heads/") return fixture.branches.join("\n");
      if (command === "worktree list --porcelain") return fixture.checkedOut.map((branch) => "worktree C:/repo/" + branch + "\nbranch refs/heads/" + branch).join("\n");
      if (command === "branch --merged refs/remotes/origin/" + fixture.base + " --format=%(refname:short)") return fixture.merged.join("\n");
      if (args[0] === "branch" && args[1] === "-d") {
        fixture.removed.push(args.at(-1)!);
        return "";
      }
      throw new Error("Unexpected git command: " + command);
    },
    gh: (_cwd, args) => {
      const branch = args[args.indexOf("--head") + 1];
      const response = fixture.pullRequests.get(branch!);
      if (response === undefined) throw new Error("No PR data for " + branch);
      return response;
    },
  };
}

function pullRequest(branch: string, base = "main", state = "MERGED"): string {
  return JSON.stringify([{ headRefName: branch, baseRefName: base, state, headRepository: { nameWithOwner: "CYoJkoY/AzSkills" } }]);
}

const fixture: Fixture = {
  base: "main",
  branches: ["main", "issue/merged", "issue/unmerged", "issue/wrong-base", "issue/wrong-repository", "issue/worktree", "issue/not-ancestor"],
  merged: ["main", "issue/merged", "issue/unmerged", "issue/wrong-base", "issue/wrong-repository", "issue/worktree"],
  checkedOut: ["main", "issue/worktree"],
  pullRequests: new Map([
    ["issue/merged", pullRequest("issue/merged")],
    ["issue/unmerged", pullRequest("issue/unmerged", "main", "OPEN")],
    ["issue/wrong-base", pullRequest("issue/wrong-base", "develop")],
    ["issue/wrong-repository", JSON.stringify([{ headRefName: "issue/wrong-repository", baseRefName: "main", state: "MERGED", headRepository: { nameWithOwner: "fork/AzSkills" } }])],
  ]),
  removed: [],
  commands: [],
  dirty: false,
};

assert.deepEqual(await reclaimMergedBranches("C:/repo", fake(fixture)), []);
assert.deepEqual(fixture.removed, ["issue/merged"]);
assert.ok(fixture.commands.some((args) => args.join(" ") === "git remote prune origin"));
assert.ok(!fixture.commands.some((args) => args.at(-1) === "issue/not-ancestor"));

fixture.dirty = true;
fixture.removed.length = 0;
fixture.commands.length = 0;
assert.deepEqual(await reclaimMergedBranches("C:/repo", fake(fixture)), []);
assert.deepEqual(fixture.removed, [], "dirty checkout must not remove any local branches");
assert.ok(!fixture.commands.some((args) => args[0] === "gh"));

const slashedBase: Fixture = {
  base: "release/1.0",
  branches: ["main", "issue/slash-base"],
  merged: ["main", "issue/slash-base"],
  checkedOut: ["main"],
  pullRequests: new Map([["issue/slash-base", pullRequest("issue/slash-base", "release/1.0")]]),
  removed: [],
  commands: [],
  dirty: false,
};
assert.deepEqual(await reclaimMergedBranches("C:/repo", fake(slashedBase)), []);
assert.deepEqual(slashedBase.removed, ["issue/slash-base"], "a default branch containing a slash must be parsed in full");

const failing: BranchCleanupIO = {
  git: (_cwd, args) => {
    if (args[0] === "rev-parse") return "C:/repo";
    if (args[0] === "status") return " M file";
    if (args[0] === "remote") throw new Error("offline");
    throw new Error("unexpected command");
  },
  gh: () => "[]",
};
assert.deepEqual(await reclaimMergedBranches("C:/repo", failing), ["Remote-tracking refs were not pruned: offline"]);

process.stdout.write("Branch cleanup tests passed: merged PR and ancestry required, worktrees/dirty state preserved, prune failure reported.\n");
