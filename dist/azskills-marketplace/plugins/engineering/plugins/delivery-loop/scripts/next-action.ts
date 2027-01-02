/*
 * The single next delivery step for an open task.
 *
 * The delivery loop already gates every step, but the steps are only reached
 * when the model remembers to run them. A turn that opens the pull request and
 * stops, or that commits a stage and stops, leaves the ledger half-delivered
 * with no error. This module turns the task record into the one command that
 * moves the task forward, so a Stop hook, a SessionStart briefing, and the
 * `azflow next` command all agree on where the loop is and what it needs next.
 *
 * Everything here is pure: it reads task fields only, never git or the network,
 * so the rules are unit tested without a repository.
 */

import type { Task } from "./state.ts";
import { isAcceptancePlan } from "./acceptance.ts";
import { reviewConverged } from "./review-progress.ts";

export type DeliveryActionKind =
  | "claim"
  | "issue"
  | "review"
  | "pr"
  | "ship"
  | "cleanup"
  | "verify-issue";

export interface DeliveryAction {
  readonly taskId: string;
  readonly title: string;
  readonly status: string;
  readonly kind: DeliveryActionKind;
  /** The exact command that advances the task. */
  readonly command: string;
  /** One sentence naming why this is the next step. */
  readonly detail: string;
  /** Linked issue number, or null when the task has none yet. */
  readonly issue: number | null;
}

/** Statuses that need no further work. */
const TERMINAL_STATUSES: ReadonlySet<string> = new Set(["merged", "abandoned"]);

export function isTerminalDeliveryStatus(status: string): boolean {
  return TERMINAL_STATUSES.has(status);
}

/**
 * How far along a task is, used to finish the task closest to done first.
 * Higher is further along; the order mirrors the workflow, not the status name.
 */
function progressRank(task: Task): number {
  if (task.status === "merged-issue-open") return 90;
  if (task.pr !== null) return 80;
  if (task.review !== null && task.review.verdict === "PASS") return 70;
  if (task.review !== null) return 50;
  if (task.branch !== null && task.worktree !== null) return 30;
  if (task.issue !== null) return 20;
  if (task.status === "planned") return 10;
  return 0;
}

function taskAction(task: Task, requiredCleanReviews: number): DeliveryAction | null {
  const base = { taskId: task.id, title: task.title, status: task.status, issue: task.issue };
  if ((task.status === "merged" || task.status === "merged-issue-open") && task.cleanupPending === true) {
    return { ...base, kind: "cleanup", command: "azflow cleanup " + task.id, detail: "the merge completed but task artifacts still need cleanup" };
  }
  if (task.status === "merged-issue-open") {
    return {
      ...base,
      kind: "verify-issue",
      command: "azflow ship " + task.id + " --verify-issue",
      detail:
        "the pull request merged but issue " +
        (task.issue === null ? "(unknown)" : "#" + String(task.issue)) +
        " needs post-merge acceptance on the clean, fetched base; failure continues under the same issue",
    };
  }
  if (task.status === "planned") {
    return {
      ...base,
      kind: "claim",
      command: "azflow claim " + task.id,
      detail: "the task is planned but was never claimed, so it has no branch or worktree",
    };
  }
  // From here the task is active or in review.
  if (task.issue === null) {
    return {
      ...base,
      kind: "issue",
      command: "azflow issue " + task.id,
      detail: "the task has no linked issue, so its commits and pull request cannot cite or close one",
    };
  }
  if (task.branch === null || task.worktree === null) {
    return {
      ...base,
      kind: "claim",
      command: "azflow claim " + task.id,
      detail: "the task has no branch and worktree yet, so the change has nowhere to be isolated",
    };
  }
  if (!isAcceptancePlan(task.acceptancePlan)) {
    return {
      ...base,
      kind: "review",
      command: "azflow acceptance-plan " + task.id + " --input <acceptance-plan.json>",
      detail: "record original acceptance criteria and explicit version/tag decisions before delivery",
    };
  }
  const unpublished = task.unpublishedReviewRounds?.[0];
  if (unpublished !== undefined) {
    return { ...base, kind: "review", command: "azflow review-post " + task.id + " --round " + String(unpublished), detail: "publish the pending scored review; safe local edits and tests remain available while remote posting is blocked" };
  }
  if (task.review === null) {
    return {
      ...base,
      kind: "review",
      command:
        "azflow review-open " + task.id + " && azflow review " + task.id +
        " --input <review.json> --reviewer <fresh id> --scan",
      detail: "the branch has no review record yet; commit the change, then review the cumulative diff independently",
    };
  }
  if (task.review.verdict === "FAIL") {
    return {
      ...base,
      kind: "review",
      command: "azflow review-open " + task.id + " && azflow review " + task.id + " --input <review.json> --reviewer <fresh id> --scan",
      detail:
        "the last review did not pass (" + task.review.score.toFixed(2) + "); fix the findings and re-review",
    };
  }
  if (!reviewConverged(task.review, task.review.headSha, requiredCleanReviews)) {
    return {
      ...base,
      kind: "review",
      command: "azflow review-open " + task.id + " && azflow review " + task.id + " --input <review.json> --reviewer <fresh id> --scan",
      detail: String(task.review.cleanStreak ?? 0) + " of " + String(requiredCleanReviews) + " consecutive clean reviews; review the unchanged head in a fresh context",
    };
  }
  if (task.pr === null) {
    return {
      ...base,
      kind: "pr",
      command: "azflow pr " + task.id,
      detail: "the review passed; open the PR referencing the issue without auto-closing it",
    };
  }
  return {
    ...base,
    kind: "ship",
    command: "azflow ship " + task.id,
    detail: "run the merge gates, then verify the original result on the merged base before closing the issue",
  };
}

/**
 * The action that advances the most complete open task, or null when every
 * task is already merged or abandoned. Planned tasks are included; callers that
 * must not start new work filter them out before calling.
 */
export function nextDeliveryAction(tasks: readonly Task[], requiredCleanReviews = 1): DeliveryAction | null {
  const open = tasks.filter((task) => (task.followUp === undefined || task.cleanupPending === true) && (!isTerminalDeliveryStatus(task.status) || task.cleanupPending === true));
  if (open.length === 0) return null;
  const ranked = [...open].sort((left, right) => {
    const byProgress = progressRank(right) - progressRank(left);
    if (byProgress !== 0) return byProgress;
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
  });
  for (const task of ranked) {
    const action = taskAction(task, requiredCleanReviews);
    if (action?.kind === "verify-issue") {
      const debt = tasks.find((candidate) => candidate.issue === task.issue && candidate.followUp !== undefined && candidate.acceptancePublished !== true);
      if (debt !== undefined) return taskAction(debt, requiredCleanReviews);
      if (task.acceptance?.passed === true && task.acceptancePublished === true) {
        const sibling = ranked.find((candidate) => candidate.id !== task.id && candidate.issue === task.issue && !(candidate.acceptance?.passed === true && candidate.acceptancePublished === true && candidate.acceptance.headSha === task.acceptance?.headSha));
        if (sibling !== undefined) return taskAction(sibling, requiredCleanReviews);
      }
    }
    if (action !== null) return action;
  }
  return null;
}

/** Open tasks a Stop hook may resume: everything except not-yet-started work. */
export function resumableDeliveryTasks(tasks: readonly Task[]): Task[] {
  return tasks.filter((task) => (task.status !== "planned" || task.follows !== undefined) && (!isTerminalDeliveryStatus(task.status) || task.cleanupPending === true));
}

/**
 * The Stop-time correction that turns an early stop back into the loop.
 *
 * It names the next command, states the canonical tail of the workflow, and
 * ties the pull request to the issue number so a hand-written body cannot drop
 * the closing reference. It is deliberately one screen long: the model is
 * continuing a run, not reading a manual.
 */
export function deliveryContinueReason(action: DeliveryAction): string {
  const lines = [
    "AZFLOW DELIVERY INCOMPLETE: task " + action.taskId + ' ("' + action.title + '") is still ' + action.status + ".",
    "This turn is ending before the delivery loop finished, so continue instead of stopping.",
    "",
    "Next step: `" + action.command + "`",
    "Why: " + action.detail + ".",
  ];
  if (action.issue !== null) {
    lines.push("Linked issue: #" + String(action.issue) + ". The pull request body must carry `Refs #" + String(action.issue) + "`; never auto-close it on merge.");
  }
  lines.push(
    "",
    "Run the loop to the end in this turn: commit each stage with `azflow commit`, score it with",
    "`azflow review`, open the pull request with `azflow pr`, mark it ready, and merge it with",
    "`azflow ship`. Do not hand-merge, hand-write the pull request, or create the pull request",
    "with raw `gh`; the guard refuses those so the gates stay true.",
    "After merge, run `azflow ship <task> --verify-issue` on the clean fetched base. Close the issue only after acceptance passes.",
    "A failed check creates a follow-up under the same issue; continue with another PR. A blocked remote step does not revoke local editing or testing.",
    "Stop only after verified acceptance, a user stop, or a concrete blocker with its retry command. `azflow next` prints this",
    "same next step if you lose the thread.",
  );
  return lines.join("\n");
}

/**
 * The SessionStart briefing for a delivery task that is still open. Returns null
 * when there is nothing to resume, so a healthy session gets no noise.
 */
export function deliveryBriefing(tasks: readonly Task[], requiredCleanReviews = 1): string | null {
  const action = nextDeliveryAction(resumableDeliveryTasks(tasks), requiredCleanReviews);
  if (action === null) return null;
  const lines = [
    "<azflow-delivery>",
    "A delivery task is still open in this repository: " + action.taskId + ' ("' + action.title + '") [' + action.status + "].",
    "Next: `" + action.command + "` - " + action.detail + ".",
  ];
  if (action.issue !== null) {
    lines.push("The pull request must carry `Refs #" + String(action.issue) + "`; merge is not issue acceptance.");
  }
  lines.push(
    "Resume from the ledger, not from memory, and finish it before starting unrelated work.",
    "`azflow next` prints the same next step.",
    "</azflow-delivery>",
  );
  return lines.join("\n");
}
