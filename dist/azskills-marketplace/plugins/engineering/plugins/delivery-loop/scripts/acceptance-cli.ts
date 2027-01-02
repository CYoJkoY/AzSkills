import { readFile } from "node:fs/promises";
import path from "node:path";
import { acceptanceReport, evaluateAcceptance, isAcceptancePlan } from "./acceptance.ts";
import type { AcceptanceRecord } from "./acceptance.ts";
import { currentBranch, git, issueClose, issueComment, issueReopen, issueViewState, prComments, prView, revParse, runShell } from "./externals.ts";
import { findTask, isRecord, makeTask, newTaskId, requireState, touch, withLock } from "./state.ts";
import { reviewConverged } from "./review-progress.ts";
import { validateReviewComment } from "./score.ts";
import type { Task } from "./state.ts";

export async function recordAcceptancePlan(project: string, id: string, input: string, recover = false): Promise<void> {
  const plan: unknown = JSON.parse(await readFile(path.resolve(project, input), "utf8"));
  if (!isAcceptancePlan(plan)) throw new Error("Acceptance plan needs named criteria and explicit version/tag decisions (required with command, or not-needed with reason).");
  const task = findTask(await requireState(project), id);
  const recovering = recover && task.acceptancePlan === undefined && task.acceptance === undefined && task.followUp === undefined;
  if (recovering) {
    if (!isRecord(plan) || typeof plan.source !== "string" || plan.source.trim() === "" || task.issue === null) throw new Error("Recovery needs a linked issue and source identifying its original acceptance criteria.");
    issueComment(project, task.issue, "## Recovered original acceptance plan\n\nSource: " + plan.source + "\n\n```json\n" + JSON.stringify(plan, null, 2) + "\n```");
  }
  await withLock(project, async (state) => {
    const task = findTask(state, id);
    if (!recovering && (task.review !== null || task.status === "merged" || task.status === "merged-issue-open" || task.acceptance !== undefined || task.follows !== undefined)) {
      throw new Error("Acceptance criteria are frozen after review; continue on the follow-up without weakening the original contract. Legacy tasks missing a plan may use --recover-plan with the original source.");
    }
    task.acceptancePlan = plan;
    touch(task);
  });
}

export async function finishIssueAcceptance(project: string, task: Task, prNumber: number, dryRun: boolean, evidenceFile?: string): Promise<boolean> {
  const state = await requireState(project);
  if (task.issue === null) throw new Error("Task has no linked issue to verify");
  if (task.followUp !== undefined) {
    if (task.acceptance === undefined || task.review === null) throw new Error("Incomplete acceptance recovery record");
    if (!dryRun) {
      issueComment(project, task.issue, acceptanceReport(task.id, task.issue, prNumber, task.review.score, task.acceptance, task.followUp));
      await withLock(project, async (fresh) => { findTask(fresh, task.id).acceptancePublished = true; });
    }
    return false;
  }
  if (!isAcceptancePlan(task.acceptancePlan)) throw new Error("Missing acceptance plan; keep the issue open and recover the original criteria before retrying.");
  const pr = prView(project, prNumber);
  if (pr.state !== "MERGED" || !pr.mergeCommit || pr.baseRefName !== state.config.base) throw new Error("Acceptance requires a merged PR on the configured base with a confirmed merge commit.");
  if (task.review === null || !reviewConverged(task.review, pr.headRefOid, state.config.requiredCleanReviews ?? 1) || (task.unpublishedReviewRounds ?? []).length > 0) {
    throw new Error("Acceptance requires the scored passing review for the merged PR head.");
  }
  const expectedReview = { taskId: task.id, round: task.review.round, headSha: task.review.headSha, verdict: task.review.verdict, score: task.review.score };
  if (!prComments(project, prNumber).some((comment) => validateReviewComment(comment.body, expectedReview).length === 0)) {
    throw new Error("Merged PR is missing its public scored review; retry azflow review-post " + task.id + " before acceptance.");
  }
  if (dryRun) return false;
  issueReopen(project, task.issue);
  const fetched = git(["fetch", state.config.remote, state.config.base], { cwd: project });
  if (fetched.status !== 0) throw new Error("Cannot fetch the acceptance base: " + fetched.stderr);
  if (currentBranch(project) !== state.config.base || git(["status", "--porcelain"], { cwd: project }).stdout.trim() !== "") {
    throw new Error("Acceptance needs a clean base checkout. Local repair remains allowed; preserve changes before syncing the base.");
  }
  const headSha = revParse(project, "HEAD");
  if (headSha !== revParse(project, "FETCH_HEAD") || git(["merge-base", "--is-ancestor", pr.mergeCommit, headSha], { cwd: project }).status !== 0) {
    throw new Error("Acceptance checkout must equal the fetched base and contain the merged PR; fast-forward it and retry.");
  }
  const evidence: unknown = evidenceFile === undefined ? null : JSON.parse(await readFile(path.resolve(project, evidenceFile), "utf8"));
  let record: AcceptanceRecord = evaluateAcceptance(task.acceptancePlan, headSha, evidence, (command) => runShell(command, project));
  if (revParse(project, "HEAD") !== headSha || git(["status", "--porcelain"], { cwd: project }).stdout.trim() !== "") {
    record = { ...record, passed: false, checks: [...record.checks, { name: "acceptance checkout unchanged", passed: false, evidence: "Acceptance checks changed the checkout. Preserve the edits; move the repair to the follow-up branch before restoring a clean base. No local work was discarded." }] };
  }
  const followUp = await withLock(project, async (fresh) => {
    const stored = findTask(fresh, task.id);
    stored.acceptance = record;
    stored.acceptancePublished = false;
    stored.status = "merged-issue-open";
    touch(stored);
    if (record.passed) return undefined;
    if (stored.followUp !== undefined) return stored.followUp;
    const next = makeTask(newTaskId(fresh), task.title, [...task.touch]);
    next.issue = task.issue;
    next.notes = task.notes + "\nRepair failed post-merge acceptance for " + task.id + ":\n" + record.checks.filter((check) => !check.passed).map((check) => check.name + ": " + check.evidence).join("\n");
    next.acceptancePlan = task.acceptancePlan;
    next.follows = task.id;
    stored.followUp = next.id;
    fresh.tasks.push(next);
    return next.id;
  });
  const report = acceptanceReport(task.id, task.issue, prNumber, task.review.score, record, followUp);
  issueComment(project, task.issue, report);
  await withLock(project, async (fresh) => { findTask(fresh, task.id).acceptancePublished = true; });
  if (!record.passed) return false;
  const related = (await requireState(project)).tasks.filter((candidate) => candidate.issue === task.issue);
  const debt = related.filter((candidate) => candidate.acceptance !== undefined && candidate.acceptancePublished !== true);
  if (debt.length > 0) throw new Error("Issue has unpublished acceptance reports: " + debt.map((candidate) => candidate.id).join(", ") + "; retry their --verify-issue publication before closure. Local follow-up repair remains available.");
  const siblings = related.filter((candidate) => candidate.id !== task.id && candidate.followUp === undefined && candidate.status !== "merged" && candidate.status !== "abandoned" && !(candidate.acceptance?.passed === true && candidate.acceptancePublished === true && candidate.acceptance.headSha === headSha));
  if (siblings.length > 0) throw new Error("Issue still has unfinished tasks: " + siblings.map((candidate) => candidate.id).join(", "));
  if (issueViewState(project, task.issue).toUpperCase() !== "CLOSED") issueClose(project, task.issue, "Post-merge acceptance passed at " + headSha + " after PR #" + String(prNumber) + ".");
  if (issueViewState(project, task.issue).toUpperCase() !== "CLOSED") throw new Error("Acceptance passed, but issue closure is unconfirmed; retry --verify-issue.");
  await withLock(project, async (fresh) => {
    const visited = new Set<string>();
    const accepted = fresh.tasks.filter((candidate) => candidate.issue === task.issue && candidate.acceptance?.passed === true && candidate.acceptancePublished === true && candidate.acceptance.headSha === headSha);
    for (const candidate of accepted) {
      let stored = candidate;
      while (!visited.has(stored.id)) {
        visited.add(stored.id);
        stored.status = "merged";
        touch(stored);
        if (stored.follows === undefined) break;
        stored = findTask(fresh, stored.follows);
      }
    }
  });
  return true;
}
