import assert from "node:assert/strict";
import { createEgmReviewPlan, missingEgmReviewers, selectEgmPersonas } from "../scripts/egm-review.ts";

const sourcePlan = createEgmReviewPlan(["src/cart/total.ts", "src/cart/total.test.ts"]);
assert.deepEqual(sourcePlan.map((reviewer) => reviewer.persona), [
  "implementation_readiness",
  "codebase_details",
  "style",
]);
assert.ok(sourcePlan.every((reviewer) => reviewer.id.startsWith("egm-") && reviewer.instructionFile.endsWith(".md")));
assert.throws(() => createEgmReviewPlan([]), /non-empty cumulative diff/);
assert.deepEqual(selectEgmPersonas(["docs/review-process.md", "plugins/delivery-loop/references/egm-review.md"]), [
  "comprehension",
  "style",
  "codebase_details",
]);
assert.deepEqual(selectEgmPersonas(["docs/architecture/adr-0001.md", "src/architecture.ts"]), [
  "design_critic",
  "structural",
  "codebase_details",
]);

const complete = sourcePlan.map((reviewer) => ({
  id: reviewer.id,
  persona: reviewer.persona,
  status: "completed",
  freshContext: true,
  filesRead: ["src/cart/total.ts", reviewer.instructionFile],
}));
const changedFiles = ["src/cart/total.ts"];
assert.deepEqual(missingEgmReviewers(sourcePlan, changedFiles, complete), []);
assert.deepEqual(missingEgmReviewers(sourcePlan, changedFiles, complete.slice(0, 2)), ["egm-style"]);
assert.deepEqual(missingEgmReviewers(sourcePlan, changedFiles, complete.map((reviewer, index) =>
  index === 0 ? { ...reviewer, freshContext: false } : reviewer)), ["egm-implementation-readiness"]);
assert.deepEqual(missingEgmReviewers(sourcePlan, changedFiles, complete.map((reviewer, index) =>
  index === 0 ? { ...reviewer, id: "wrong-reviewer" } : reviewer)), ["egm-implementation-readiness"]);
assert.deepEqual(missingEgmReviewers(sourcePlan, changedFiles, complete.map((reviewer, index) =>
  index === 0 ? { ...reviewer, filesRead: ["src/cart/total.ts"] } : reviewer)), ["egm-implementation-readiness"]);
assert.deepEqual(missingEgmReviewers(sourcePlan, changedFiles, complete.map((reviewer, index) =>
  index === 0 ? { ...reviewer, filesRead: [sourcePlan[index]!.instructionFile, "src/cart/unrelated.ts"] } : reviewer)), ["egm-implementation-readiness"]);

console.log("egm-review.test.ts: file-sensitive plans and complete fresh-role attestation passed");
