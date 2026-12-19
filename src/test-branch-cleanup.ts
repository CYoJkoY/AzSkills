import assert from "node:assert/strict";
import { reclaimMergedBranches, type BranchCleanupIO } from "../plugins/codex-plugin/taste/hooks/branch-cleanup.ts";

interface Branch {
  readonly name: string;
  readonly tip: string;
}

interface Fixture {
  readonly base: string;
  readonly branches: Branch[];
  readonly merged: string[];
  readonly checkedOut: string[];
  readonly pullRequests: Map<string, string>;
  readonly removed: string[];
  readonly commands: string[][];
  dirty: boolean;
}

function tips(branches: readonly Branch[]): Map<string, string> {
  return new Map(branches.map((branch) => [branch.name, branch.tip]));
}

function fake(fixture: Fixture): BranchCleanupIO {
  const tipsByName = tips(fixture.branches);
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
      if (command === "for-each-ref --format=%(refname:short)%00%(objectname) refs/heads/") {
        return fixture.branches.map((branch) => branch.name + "\0" + branch.tip).join("\n");
      }
      if (command === "worktree list --porcelain") return fixture.checkedOut.map((branch) => "worktree C:/repo/" + branch + "\nbranch refs/heads/" + branch).join("\n");
      if (command === "branch --merged refs/remotes/origin/" + fixture.base + " --format=%(refname:short)") return fixture.merged.join("\n");
      if (args[0] === "branch" && (args[1] === "-d" || args[1] === "-D")) {
        const branch = args.at(-1)!;
        if (args[1] === "-d" && !fixture.merged.includes(branch)) throw new Error("the branch " + branch + " is not fully merged");
        assert.ok(tipsByName.has(branch), "only a known branch can be removed");
        fixture.removed.push(branch);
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

function pullRequest(branch: string, tip: string, base = "main", state = "MERGED"): string {
  return JSON.stringify([{ headRefName: branch, baseRefName: base, state, headRefOid: tip, headRepository: { nameWithOwner: "CYoJkoY/AzSkills" } }]);
}

const fixture: Fixture = {
  base: "main",
  branches: [
    { name: "main", tip: "t-main" },
    { name: "issue/merged", tip: "t-merged" },
    { name: "issue/squashed", tip: "t-squashed" },
    { name: "issue/unmerged", tip: "t-unmerged" },
    { name: "issue/wrong-base", tip: "t-wrong-base" },
    { name: "issue/wrong-repository", tip: "t-wrong-repository" },
    { name: "issue/wrong-tip", tip: "t-wrong-tip" },
    { name: "issue/worktree", tip: "t-worktree" },
  ],
  merged: ["main", "issue/merged", "issue/unmerged", "issue/wrong-base", "issue/wrong-repository", "issue/wrong-tip", "issue/worktree"],
  checkedOut: ["main", "issue/worktree"],
  pullRequests: new Map([
    ["issue/merged", pullRequest("issue/merged", "t-merged")],
    ["issue/squashed", pullRequest("issue/squashed", "t-squashed")],
    ["issue/unmerged", pullRequest("issue/unmerged", "t-unmerged", "main", "OPEN")],
    ["issue/wrong-base", pullRequest("issue/wrong-base", "t-wrong-base", "develop")],
    ["issue/wrong-repository", JSON.stringify([{ headRefName: "issue/wrong-repository", baseRefName: "main", state: "MERGED", headRefOid: "t-wrong-repository", headRepository: { nameWithOwner: "fork/AzSkills" } }])],
    ["issue/wrong-tip", pullRequest("issue/wrong-tip", "t-somewhere-else")],
  ]),
  removed: [],
  commands: [],
  dirty: false,
};

assert.deepEqual(await reclaimMergedBranches("C:/repo", fake(fixture)), [
  "Local branch issue/squashed was reclaimed after its merged pull request; the branch tip was not an ancestor of main (rewritten history).",
]);
assert.deepEqual(fixture.removed.sort(), ["issue/merged", "issue/squashed"]);
assert.ok(fixture.commands.some((args) => args.join(" ") === "git branch -D -- issue/squashed"), "a squash-merged branch is force-deleted after PR verification");
assert.ok(fixture.commands.some((args) => args.join(" ") === "git remote prune origin"));
assert.ok(!fixture.commands.some((args) => args.at(-1) === "issue/wrong-tip"), "a branch whose tip differs from the merged PR head is kept");
assert.ok(!fixture.removed.includes("issue/worktree"), "a branch held by a worktree is kept");
assert.ok(!fixture.removed.includes("issue/unmerged"), "an open pull request never authorizes deletion");

fixture.dirty = true;
fixture.removed.length = 0;
fixture.commands.length = 0;
assert.deepEqual(await reclaimMergedBranches("C:/repo", fake(fixture)), []);
assert.deepEqual(fixture.removed, [], "dirty checkout must not remove any local branches");
assert.ok(!fixture.commands.some((args) => args[0] === "gh"));

const slashedBase: Fixture = {
  base: "release/1.0",
  branches: [{ name: "main", tip: "t-main" }, { name: "issue/slash-base", tip: "t-slash" }],
  merged: ["main", "issue/slash-base"],
  checkedOut: ["main"],
  pullRequests: new Map([["issue/slash-base", pullRequest("issue/slash-base", "t-slash", "release/1.0")]]),
  removed: [],
  commands: [],
  dirty: false,
};
assert.deepEqual(await reclaimMergedBranches("C:/repo", fake(slashedBase)), []);
assert.deepEqual(slashedBase.removed, ["issue/slash-base"], "a default branch containing a slash must be parsed in full");

const unverified: Fixture = {
  base: "main",
  branches: [{ name: "main", tip: "t-main" }, { name: "issue/no-pr", tip: "t-no-pr" }],
  merged: ["main"],
  checkedOut: ["main"],
  pullRequests: new Map(),
  removed: [],
  commands: [],
  dirty: false,
};
assert.deepEqual(await reclaimMergedBranches("C:/repo", fake(unverified)), ["Local branch issue/no-pr was kept: No PR data for issue/no-pr"]);
assert.deepEqual(unverified.removed, [], "a branch without verified PR data is kept");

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

process.stdout.write("Branch cleanup tests passed: verified merged PR reclaims squash-merged branches, tip/base/repository mismatches and worktrees are kept, dirty state preserves all branches, prune failure reported.\n");
