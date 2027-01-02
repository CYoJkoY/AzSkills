/*
 * Unit tests for the one-step delivery plan. Every gate already knows whether
 * it may run; these rules decide which gate is next, so a Stop hook and a
 * SessionStart briefing can resume the loop without guessing from prose.
 */
import assert from "node:assert/strict";
import {
  deliveryBriefing,
  deliveryContinueReason,
  isTerminalDeliveryStatus,
  nextDeliveryAction,
  resumableDeliveryTasks,
} from "../scripts/next-action.ts";
import { makeTask } from "../scripts/state.ts";
import type { Task } from "../scripts/state.ts";

const task = (id: string, patch: Partial<Task> = {}): Task => ({
  ...makeTask(id, patch.title ?? "Deliver " + id, ["plugins/delivery-loop/**"]),
  acceptancePlan: { criteria: [{ name: "original result", command: "npm test" }], version: { decision: "not-needed", reason: "test" }, tag: { decision: "not-needed", reason: "test" } },
  ...patch,
});

const review = (verdict: "PASS" | "FAIL", score: number) => ({
  headSha: "abc123",
  round: 1,
  score: verdict === "PASS" ? 5 : score,
  engine: "egm" as const,
  cleanStreak: verdict === "PASS" ? 5 : 0,
  verdict,
  at: "2026-01-01T00:00:00.000Z",
});

assert.equal(isTerminalDeliveryStatus("merged"), true);
const failedParent = task("T-0100", { status: "merged-issue-open", issue: 42, followUp: "T-0101", acceptancePublished: false });
const localRepair = task("T-0101", { status: "planned", issue: 42, follows: "T-0100" });
assert.equal(nextDeliveryAction([failedParent, localRepair])?.taskId, "T-0101", "publication debt must not starve local follow-up repair");
assert.equal(nextDeliveryAction([failedParent, { ...localRepair, status: "merged-issue-open" }])?.taskId, "T-0100", "publication debt remains a closure gate once local repair reaches acceptance");
assert.equal(isTerminalDeliveryStatus("abandoned"), true);
assert.equal(isTerminalDeliveryStatus("review"), false);
assert.equal(isTerminalDeliveryStatus("merged-issue-open"), false);

assert.equal(nextDeliveryAction([]), null);
assert.equal(nextDeliveryAction([task("T-1", { status: "merged" })]), null);
assert.equal(nextDeliveryAction([task("T-1", { status: "merged", cleanupPending: true })])?.kind, "cleanup");
assert.equal(nextDeliveryAction([task("T-1", { status: "merged-issue-open", cleanupPending: true })])?.kind, "cleanup");

// Each task field selects exactly one command, in workflow order.
const planned = nextDeliveryAction([task("T-1")]);
assert.equal(planned?.kind, "claim");
assert.equal(planned?.command, "azflow claim T-1");

const issue = nextDeliveryAction([task("T-1", { status: "active" })]);
assert.equal(issue?.kind, "issue");
assert.equal(issue?.command, "azflow issue T-1");

const branch = nextDeliveryAction([task("T-1", { status: "active", issue: 42 })]);
assert.equal(branch?.kind, "claim");
assert.equal(branch?.command, "azflow claim T-1");

const reviewMissing = nextDeliveryAction([
  task("T-1", {
    status: "active",
    issue: 42,
    branch: "issue/t-0001",
    worktree: ".azflow/worktrees/T-0001",
  }),
]);
assert.equal(reviewMissing?.kind, "review");
assert.match(reviewMissing?.command ?? "", /azflow review-open T-1/);
assert.match(reviewMissing?.command ?? "", /azflow review T-1/);

const reviewFailed = nextDeliveryAction([
  task("T-1", {
    status: "review",
    issue: 42,
    branch: "issue/t-0001",
    worktree: ".azflow/worktrees/T-0001",
    review: review("FAIL", 4.20),
  }),
]);
assert.equal(reviewFailed?.kind, "review");
assert.match(reviewFailed?.detail ?? "", /4\.20/);

const pullRequest = nextDeliveryAction([
  task("T-1", {
    status: "review",
    issue: 42,
    branch: "issue/t-0001",
    worktree: ".azflow/worktrees/T-0001",
    review: review("PASS", 4.85),
  }),
]);
assert.equal(pullRequest?.kind, "pr");
assert.equal(pullRequest?.command, "azflow pr T-1");
assert.equal(pullRequest?.issue, 42);

const ship = nextDeliveryAction([
  task("T-1", {
    status: "review",
    issue: 42,
    branch: "issue/t-0001",
    worktree: ".azflow/worktrees/T-0001",
    review: review("PASS", 4.85),
    pr: 7,
  }),
]);
assert.equal(ship?.kind, "ship");
assert.equal(ship?.command, "azflow ship T-1");
const pending = task("T-1", {
  status: "review", issue: 42, branch: "issue/t-0001", worktree: ".azflow/worktrees/T-0001", pr: 7,
  review: { ...review("PASS", 5), cleanStreak: 1 },
});
assert.equal(nextDeliveryAction([pending])?.kind, "ship");
assert.equal(nextDeliveryAction([pending], 1)?.kind, "ship");
assert.equal(nextDeliveryAction([pending], 2)?.kind, "review");

const verify = nextDeliveryAction([task("T-1", { status: "merged-issue-open", issue: 42, pr: 7 })]);
assert.equal(verify?.kind, "verify-issue");
assert.equal(verify?.command, "azflow ship T-1 --verify-issue");

const acceptedSibling = task("T-1", {
  status: "merged-issue-open", issue: 42, pr: 7, acceptancePublished: true,
  acceptance: { headSha: "accepted-base", passed: true, at: "2027-01-02T00:00:00Z", checks: [] },
});
const unacceptedSibling = task("T-2", { status: "merged-issue-open", issue: 42, pr: 8 });
assert.equal(nextDeliveryAction([acceptedSibling, unacceptedSibling])?.taskId, "T-2");
assert.equal(nextDeliveryAction([acceptedSibling, task("T-2", { issue: 42, follows: "T-1" })])?.command, "azflow claim T-2");

// The task closest to done wins, and ties break by id, so a resumed run
// finishes what is nearly delivered before claiming new work.
const closest = nextDeliveryAction([
  task("T-1"),
  task("T-2", {
    status: "review",
    issue: 42,
    branch: "issue/t-0002",
    worktree: ".azflow/worktrees/T-0002",
    review: review("PASS", 4.85),
  }),
]);
assert.equal(closest?.taskId, "T-2");
assert.equal(closest?.kind, "pr");

const tie = nextDeliveryAction([task("T-2"), task("T-1")]);
assert.equal(tie?.taskId, "T-1");

// A Stop hook resumes active work but never starts a task nobody claimed.
assert.deepEqual(
  resumableDeliveryTasks([task("T-1"), task("T-2", { status: "review" }), task("T-3", { status: "merged" })]).map(
    (entry) => entry.id,
  ),
  ["T-2"],
);

const reason = deliveryContinueReason(pullRequest);
assert.match(reason, /^AZFLOW DELIVERY INCOMPLETE: task T-1/);
assert.match(reason, /azflow pr T-1/);
assert.match(reason, /Refs #42/);
assert.match(reason, /Close the issue only after acceptance passes/);

const noIssueReason = deliveryContinueReason(issue);
assert.doesNotMatch(noIssueReason, /Refs #/);
assert.match(noIssueReason, /azflow issue T-1/);

assert.equal(deliveryBriefing([]), null);
assert.equal(deliveryBriefing([task("T-1")]), null);
const briefing = deliveryBriefing([
  task("T-1", {
    status: "review",
    issue: 42,
    branch: "issue/t-0001",
    worktree: ".azflow/worktrees/T-0001",
    review: review("PASS", 4.85),
  }),
]);
assert.ok(briefing !== null);
assert.match(briefing ?? "", /^<azflow-delivery>/);
assert.match(briefing ?? "", /azflow pr T-1/);
assert.match(briefing ?? "", /Refs #42/);
assert.match(briefing ?? "", /<\/azflow-delivery>$/);

console.log("next-action.test.ts: task step order, selection, continuation, and briefing passed");
