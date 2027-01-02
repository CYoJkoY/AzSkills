import assert from "node:assert/strict";
import {
  bashCommand,
  blankCommitReason,
  catastrophicDeleteReason,
  denyReasonForBash,
  denyReasonForTool,
  isDeliveryBoundary,
  isBoundedPush,
  isDeleteCommand,
  isShellTool,
  normalizeTool,
  reviewWindowOpen,
} from "../../codex-plugin/hooks/guard.ts";

const ctx = { branch: "issue/x", base: "main" };

assert.ok(denyReasonForBash("gh pr merge 1", ctx) !== null);
assert.equal(denyReasonForBash("gh pr merge 1", ctx, { allowManualMerge: true }), null);
assert.match(denyReasonForBash("gh issue close 12", ctx) ?? "", /post-merge|tested base/);
for (const command of ["gh --repo owner/repo issue close 12", "gh -R owner/repo issue close 12", "gh --hostname github.example issue close 12"]) {
  assert.match(denyReasonForBash(command, ctx) ?? "", /post-merge|tested base/);
}
for (const command of ["gh.exe issue close 12", "GH issue close 12", '& "E:\\Scoop\\Apps\\gh\\current\\bin\\gh.exe" issue close 12', "git status; gh issue close 12"]) {
  assert.match(denyReasonForBash(command, ctx) ?? "", /post-merge|tested base/);
}
assert.equal(denyReasonForBash("rg --fixed-strings 'gh issue close' plugins/codex-plugin/hooks/guard.ts", ctx), null);
assert.equal(denyReasonForBash('Write-Output "gh issue close 12"', ctx), null);
assert.match(denyReasonForBash("gh api repos/owner/repo/issues/12 -X PATCH -f state=closed", ctx) ?? "", /post-merge|tested base/);
assert.match(denyReasonForBash("gh.exe api --method PATCH repos/owner/repo/issues/12 --input payload.json", ctx) ?? "", /post-merge|tested base/);
assert.equal(denyReasonForBash("gh api repos/owner/repo/issues/12", ctx), null);
assert.equal(denyReasonForBash("gh api repos/owner/repo/issues/12/comments --input comment.json", ctx), null);
assert.equal(denyReasonForBash("git status --short", ctx), null);
assert.equal(denyReasonForBash("node --test test.ts", ctx), null);

assert.ok(denyReasonForBash("git commit -m 'x'", { ...ctx, branch: "main" }) !== null);
assert.equal(denyReasonForBash("git commit -m 'x'", ctx), null);

assert.ok(denyReasonForBash("git push origin main", ctx) !== null);
assert.ok(denyReasonForBash("git push origin HEAD:main", ctx) !== null);
assert.ok(denyReasonForBash("git push origin feature/x", ctx) === null);

// The sanctioned task-branch push is auto-approved; anything that rewrites,
// deletes, widens, or targets the base branch still asks the user.
assert.equal(isBoundedPush("git push -u origin issue/t-0001", ctx), true);
assert.equal(isBoundedPush("git push", { branch: "issue/t-0001", base: "main" }), true);
assert.equal(isBoundedPush("git push", { branch: "main", base: "main" }), false);
assert.equal(isBoundedPush("git push origin main", ctx), false);
assert.equal(isBoundedPush("git push origin HEAD:main", ctx), false);
assert.equal(isBoundedPush("git push --force origin issue/t-0001", ctx), false);
assert.equal(isBoundedPush("git push -f origin issue/t-0001", ctx), false);
assert.equal(isBoundedPush("git push --force-with-lease origin issue/t-0001", ctx), false);
assert.equal(isBoundedPush("git push --tags origin", ctx), false);
assert.equal(isBoundedPush("git push --all origin", ctx), false);
assert.equal(isBoundedPush("git push --mirror origin", ctx), false);
assert.equal(isBoundedPush("git push origin --delete issue/t-0001", ctx), false);
assert.equal(isBoundedPush("git push origin refs/tags/v1.2.3", ctx), false);
assert.equal(isBoundedPush("git log --oneline", ctx), false);

// Delivery boundaries are the commands that record or publish state, so the
// temporary-file gate runs only before them.
assert.equal(isDeliveryBoundary("git commit -m 'feat: x'"), true);
assert.equal(isDeliveryBoundary("git push -u origin issue/t-0001"), true);
assert.equal(isDeliveryBoundary("git merge --squash issue/t-0001"), true);
assert.equal(isDeliveryBoundary("gh issue create --title x"), true);
assert.equal(isDeliveryBoundary("gh pr create --draft --title x"), true);
assert.equal(isDeliveryBoundary("gh pr merge 1 --squash"), true);
assert.equal(isDeliveryBoundary("gh pr comment 1 --body x"), true);
assert.equal(isDeliveryBoundary("gh pr close 1"), true);
assert.equal(isDeliveryBoundary("git status --short"), false);
assert.equal(isDeliveryBoundary("git log --oneline"), false);
assert.equal(isDeliveryBoundary("gh pr view 1"), false);
assert.equal(isDeliveryBoundary("gh issue list"), false);
assert.equal(isDeliveryBoundary("node src/test-temp-manifest.ts"), false);

// A redirect into a worktree must not be judged by the caller's own branch.
const branches = new Map([
  ["E:/repo", "main"],
  ["E:/repo/.azflow/worktrees/T-0001", "issue/t-0001"],
]);
const redirected = {
  branch: "main",
  base: "main",
  branchFor: (dir: string | null): string | null => (dir === null ? "main" : branches.get(dir.replace(/\\/g, "/")) ?? null),
};
assert.equal(denyReasonForBash("cd E:/repo && git push -u origin issue/t-0001", redirected), null);
assert.equal(denyReasonForBash("git -C E:/repo/.azflow/worktrees/T-0001 push -u origin issue/t-0001", redirected), null);
assert.ok(denyReasonForBash("git -C E:/repo/.azflow/worktrees/T-0001 push origin main", redirected) !== null);
assert.ok(denyReasonForBash('git -C "E:/repo" push origin feature/x', { ...redirected, branchFor: () => "main" }) === null);

// Raw create calls bypass the linked-issue body the ship gates verify.
assert.ok(denyReasonForBash("gh pr create --title x", ctx) !== null);
assert.ok(denyReasonForBash("gh issue create --title x", ctx) !== null);
assert.equal(denyReasonForBash("gh pr create --title x", ctx, { allowGhCreate: true }), null);
assert.equal(denyReasonForBash("gh pr view 1", ctx), null);
assert.equal(denyReasonForBash("gh issue comment 1 --body x", ctx), null);

// Review text on a pull request must come from the deterministic report
// template, not from a hand-written comment.
assert.ok(denyReasonForBash("gh pr comment 1 --body x", ctx) !== null);
assert.ok(denyReasonForBash("gh pr review 1 --approve", ctx) !== null);
assert.equal(denyReasonForBash("gh pr comment 1 --body x", ctx, { allowManualPrComment: true }), null);

assert.ok(denyReasonForTool("Task") !== null);
assert.ok(denyReasonForTool("spawn_agent") !== null);
assert.equal(denyReasonForTool("Bash"), null);
assert.equal(denyReasonForTool("Read"), null);

// A sub-agent spawn is allowed only while an EGM review window is open.
const now = Date.parse("2026-01-01T00:00:00.000Z");
const openWindow = { engine: "egm", expiresAt: "2026-01-01T00:20:00.000Z" };
const expiredWindow = { engine: "egm", expiresAt: "2025-12-31T23:59:00.000Z" };
const selfWindow = { engine: "self", expiresAt: "2026-01-01T00:20:00.000Z" };
assert.equal(denyReasonForTool("spawn_agent", openWindow, now), null);
assert.ok(denyReasonForTool("spawn_agent", expiredWindow, now) !== null);
assert.ok(denyReasonForTool("spawn_agent", selfWindow, now) !== null);
assert.ok(denyReasonForTool("spawn_agent", null, now) !== null);
assert.equal(reviewWindowOpen(openWindow, now), true);
assert.equal(reviewWindowOpen(expiredWindow, now), false);

// A window bound to a head authorises only that head; a moved head closes it.
const headA = "a".repeat(40);
const headB = "b".repeat(40);
const boundWindow = { engine: "egm", expiresAt: "2026-01-01T00:20:00.000Z", headSha: headA };
assert.equal(denyReasonForTool("spawn_agent", boundWindow, now, headA), null);
assert.ok(denyReasonForTool("spawn_agent", boundWindow, now, headB) !== null);
assert.equal(reviewWindowOpen(boundWindow, now, headA), true);
assert.equal(reviewWindowOpen(boundWindow, now, headB), false);
// Unknown head on either side fails open rather than locking the reviewer out.
assert.equal(reviewWindowOpen(boundWindow, now, null), true);
assert.equal(reviewWindowOpen(openWindow, now, headB), true);

for (const name of ["Bash", "shell", "exec_command", "functions.exec_command", "PowerShell"]) {
  assert.ok(isShellTool(name), name);
}
assert.equal(normalizeTool("functions.exec_command"), "exec_command");
assert.equal(normalizeTool("mcp__codex_app__shell"), "shell");
assert.equal(isShellTool("Read"), false);
assert.equal(isShellTool("Task"), false);

assert.equal(bashCommand({ command: "git status" }), "git status");
assert.equal(bashCommand({ input: "git status" }), "git status");
assert.equal(bashCommand({ cmd: "git status" }), "git status");
assert.equal(bashCommand(null), "");

// Deleting is approved: a merged branch, a stale worktree, a scratch build
// directory, a temp file. Only a whole-volume target is refused.
assert.equal(isDeleteCommand("rm -rf build"), true);
assert.equal(isDeleteCommand("rmdir /s /q build"), true);
assert.equal(isDeleteCommand("Remove-Item -Recurse -Force .azflow/worktrees/t-0001"), true);
assert.equal(isDeleteCommand("find . -name '*.tmp' -delete"), true);
assert.equal(isDeleteCommand("git push origin --delete issue/t-0001"), true);
assert.equal(isDeleteCommand("git branch -d issue/t-0001"), true);
assert.equal(isDeleteCommand("git worktree prune"), true);
assert.equal(isDeleteCommand("git stash clear"), true);
assert.equal(isDeleteCommand("git rm --cached notes.txt"), true);
assert.equal(isDeleteCommand("rg foo"), false);
assert.equal(isDeleteCommand("git fetch --prune"), false);
assert.equal(isDeleteCommand("git commit -m x"), false);
assert.equal(isDeleteCommand("git worktree add .azflow/worktrees/t-0002"), false);

assert.equal(catastrophicDeleteReason("rm -rf build"), null);
assert.equal(catastrophicDeleteReason("git push origin --delete issue/x"), null);
assert.ok(catastrophicDeleteReason("rm -rf /") !== null);
assert.ok(catastrophicDeleteReason("rm -rf /*") !== null);
assert.ok(catastrophicDeleteReason("rm -rf ~") !== null);
assert.ok(catastrophicDeleteReason("rm -rf $HOME") !== null);
assert.ok(catastrophicDeleteReason("rm -rf $env:USERPROFILE") !== null);
assert.ok(catastrophicDeleteReason("Remove-Item -Recurse -Force C:\\") !== null);
const deleteScope = { cwd: "E:/repo", project: "E:/repo" };
assert.equal(catastrophicDeleteReason("rm -rf build", deleteScope), null);
assert.equal(catastrophicDeleteReason("rm -rf ../important", deleteScope)?.includes("outside the project"), true);
assert.equal(catastrophicDeleteReason("rm -rf .git", deleteScope)?.includes("protected repository"), true);
assert.equal(catastrophicDeleteReason("rm -rf $env:TEMP", deleteScope)?.includes("system, user, root, variable"), true);
assert.equal(catastrophicDeleteReason("rm -rf build", { cwd: "", project: "" })?.includes("scope cannot be verified"), true);
assert.equal(catastrophicDeleteReason("find . -name '*.tmp' -delete", deleteScope), null);
assert.ok(catastrophicDeleteReason("find ../ -name '*.tmp' -delete", deleteScope)?.includes("outside the project"));
assert.ok(catastrophicDeleteReason("rm", deleteScope)?.includes("missing or ambiguous"));

// A blank commit records nothing to review or resume from.
assert.equal(blankCommitReason("git commit -m 'feat: ship the guard'"), null);
assert.equal(blankCommitReason("git commit -am 'fix: guard'"), null);
assert.equal(blankCommitReason("git status"), null);
assert.ok(blankCommitReason("git commit --allow-empty -m x") !== null);
assert.ok(blankCommitReason("git commit --allow-empty-message -m x") !== null);
assert.ok(blankCommitReason("git commit -m ''") !== null);
assert.ok(blankCommitReason("git commit --message=") !== null);

console.log("guard.test.ts: all assertions passed");
