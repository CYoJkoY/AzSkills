import assert from "node:assert/strict";
import { acceptanceReport, evaluateAcceptance, isAcceptancePlan } from "../scripts/acceptance.ts";
import type { AcceptancePlan } from "../scripts/acceptance.ts";

const plan: AcceptancePlan = {
  criteria: [{ name: "original behavior", command: "check-original" }, { name: "user-visible result" }],
  version: { decision: "required", reason: "changed contract", command: "check-version" },
  tag: { decision: "not-needed", reason: "no release authorized" },
};
assert.equal(isAcceptancePlan(plan), true);
assert.equal(isAcceptancePlan({ ...plan, criteria: [] }), false);
assert.equal(isAcceptancePlan({ ...plan, criteria: [{ name: "same" }, { name: "same" }] }), false);
assert.equal(isAcceptancePlan({ ...plan, version: { decision: "required", reason: "changed" } }), false);
assert.equal(isAcceptancePlan({ ...plan, tag: { decision: "not-needed", reason: "" } }), false);
assert.equal(isAcceptancePlan({ ...plan, criteria: [{ name: "empty command", command: " " }] }), false);

const headSha = "tested-base";
const evidence = { headSha, criteria: [{ name: "user-visible result", passed: true, evidence: "Inspected the original user interaction at this SHA." }] };
const calls: string[] = [];
const run = (command: string) => { calls.push(command); return { status: 0, stdout: "passed", stderr: "" }; };
assert.throws(() => evaluateAcceptance(plan, headSha, null, run), /Manual acceptance needs/);
assert.equal(calls.length, 0, "missing manual evidence cannot accidentally run checks or approve closure");
assert.throws(() => evaluateAcceptance(plan, headSha, { ...evidence, headSha: "old-head" }, run), /tested headSha/);
assert.throws(() => evaluateAcceptance(plan, headSha, { headSha, criteria: [] }, run), /Missing or ambiguous/);
const passed = evaluateAcceptance(plan, headSha, evidence, run);
assert.equal(passed.passed, true);
assert.deepEqual(calls.slice(-2), ["check-original", "check-version"]);
assert.equal(passed.checks.length, 4);
const failed = evaluateAcceptance(plan, headSha, evidence, (command) => ({ status: command === "check-original" ? 1 : 0, stdout: "", stderr: "original bug remains" }));
assert.equal(failed.passed, false, "passing version checks cannot hide an unfixed issue");
assert.equal(failed.checks[0]?.passed, false);
const manualFailed = evaluateAcceptance(plan, headSha, { headSha, criteria: [{ name: "user-visible result", passed: false, evidence: "Visible behavior still fails." }] }, run);
assert.equal(manualFailed.passed, false);
assert.match(acceptanceReport("T-1", 42, 43, 5, failed, "T-2"), /FAIL[\s\S]*5.00\/5.00[\s\S]*Issue remains open[\s\S]*T-2/);
assert.match(acceptanceReport("T-1", 42, 43, 5, passed), /PASS[\s\S]*may now close/);
console.log("acceptance.test.ts: original criteria, manual evidence, version/tag decisions and scored reports passed");
