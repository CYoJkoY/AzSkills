import { isRecord } from "./state.ts";
import { publicationViolation } from "./publication.ts";
import type { CommandResult } from "./externals.ts";

export interface AcceptanceCriterion {
  readonly name: string;
  readonly command?: string;
}

export interface ReleaseDecision {
  readonly decision: "required" | "not-needed";
  readonly reason: string;
  readonly command?: string;
}

export interface AcceptancePlan {
  readonly criteria: readonly AcceptanceCriterion[];
  readonly version: ReleaseDecision;
  readonly tag: ReleaseDecision;
}

export interface AcceptanceCheck {
  readonly name: string;
  readonly passed: boolean;
  readonly evidence: string;
}

export interface AcceptanceRecord {
  readonly headSha: string;
  readonly at: string;
  readonly passed: boolean;
  readonly checks: readonly AcceptanceCheck[];
}

function nonempty(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function releaseDecision(value: unknown): value is ReleaseDecision {
  return isRecord(value) && nonempty(value.reason) &&
    (value.decision === "not-needed" || (value.decision === "required" && nonempty(value.command)));
}

export function isAcceptancePlan(value: unknown): value is AcceptancePlan {
  if (!isRecord(value) || !Array.isArray(value.criteria) || value.criteria.length === 0) return false;
  const names = new Set<string>();
  for (const criterion of value.criteria) {
    if (!isRecord(criterion) || !nonempty(criterion.name) || names.has(criterion.name) ||
      (criterion.command !== undefined && !nonempty(criterion.command))) return false;
    names.add(criterion.name);
  }
  return releaseDecision(value.version) && releaseDecision(value.tag);
}

export function evaluateAcceptance(
  plan: AcceptancePlan,
  headSha: string,
  manual: unknown,
  run: (command: string) => CommandResult,
): AcceptanceRecord {
  const manualCriteria = plan.criteria.filter((criterion) => criterion.command === undefined);
  if (manualCriteria.length > 0 && (!isRecord(manual) || manual.headSha !== headSha || !Array.isArray(manual.criteria))) {
    throw new Error("Manual acceptance needs --acceptance-evidence with the tested headSha and criteria evidence; keep the issue open.");
  }
  const evidence = isRecord(manual) && Array.isArray(manual.criteria) ? manual.criteria : [];
  const execute = (name: string, command: string): AcceptanceCheck => {
    const result = run(command);
    return { name, passed: result.status === 0, evidence: command + " => exit " + String(result.status) + "\n" + (result.stdout + result.stderr).trim() };
  };
  const checks: AcceptanceCheck[] = plan.criteria.map((criterion) => {
    if (criterion.command !== undefined) return execute(criterion.name, criterion.command);
    const matches = evidence.filter((entry: unknown) => isRecord(entry) && entry.name === criterion.name);
    const entry: unknown = matches[0];
    if (matches.length !== 1 || !isRecord(entry) || typeof entry.passed !== "boolean" || !nonempty(entry.evidence)) {
      throw new Error("Missing or ambiguous manual acceptance evidence: " + criterion.name);
    }
    return { name: criterion.name, passed: entry.passed, evidence: entry.evidence };
  });
  for (const name of ["version", "tag"] as const) {
    const decision = plan[name];
    checks.push(decision.decision === "required"
      ? execute(name + ": " + decision.reason, decision.command ?? "")
      : { name, passed: true, evidence: "not-needed: " + decision.reason });
  }
  return { headSha, at: new Date().toISOString(), passed: checks.every((check) => check.passed), checks };
}

function publicAcceptanceEvidence(value: string): string {
  if (publicationViolation(value) === null) return value;
  const withheld = "[Evidence withheld by publication policy; the full record is retained locally.]";
  const filtered = value.split(/\r?\n/).map((line) => publicationViolation(line) === null ? line : withheld).join("\n");
  return publicationViolation(filtered) === null ? filtered : withheld;
}

export function acceptanceReport(task: string, issue: number, pr: number, score: number, record: AcceptanceRecord, followUp?: string): string {
  return [
    "## Post-merge acceptance: " + (record.passed ? "PASS" : "FAIL"),
    "Task: " + task + " | Issue: #" + String(issue) + " | PR: #" + String(pr),
    "Tested base: `" + record.headSha + "` | Reviewed PR score: " + score.toFixed(2) + "/5.00",
    ...record.checks.map((check) => "- " + (check.passed ? "PASS" : "FAIL") + " " + publicAcceptanceEvidence(check.name) + ":\n\n```text\n" + publicAcceptanceEvidence(check.evidence).replace(/```/g, "'''") + "\n```"),
    record.passed ? "All recorded acceptance criteria passed. The linked issue may now close."
      : "Issue remains open. Continue repair under the same issue" + (followUp === undefined ? "." : " with " + followUp + "; implement, review and merge its next PR, then repeat acceptance."),
  ].join("\n\n");
}
