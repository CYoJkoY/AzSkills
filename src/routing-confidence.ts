/*
 * Routing confidence calibration.
 *
 * `azskills_apply` only hands over a workflow when the match is strong enough, and
 * the floor behind "strong enough" has to come from measurement rather than taste.
 * This script prints that measurement against the live catalogue and fails when the
 * two sets stop being separated:
 *
 *   - a request no workflow should claim must stay below the floor;
 *   - a covered request that reaches the floor must reach its own workflow.
 *
 * A covered request that stays below the floor is reported, not failed: the tool
 * answers with the candidate list instead, which is the intended fail-safe.
 *
 *   node src/routing-confidence.ts
 */
import { readFileSync } from "node:fs";

import type { PluginCatalogInput, SkillCatalogInput } from "./routing-index.ts";
import { buildRouteIndex, routeQuery, WORKFLOW_CONFIDENCE } from "./routing-index.ts";

const read = <T>(relative: string): T =>
  JSON.parse(readFileSync(new URL(relative, import.meta.url), "utf8")) as T;

const index = buildRouteIndex(
  read<SkillCatalogInput>("../skills.json"),
  read<PluginCatalogInput>("../tools/catalog/plugins.json"),
);

/** Requests AzSkills genuinely answers, with the workflow that should answer them. */
const covered: readonly { request: string; expected: string }[] = [
  { request: "write a README for this repository", expected: "document-writing" },
  { request: "write the steam workshop page", expected: "document-writing" },
  { request: "godot 3", expected: "godot-3-dev" },
  { request: "windhawk mod settings page", expected: "windhawk-mod-dev" },
  { request: "scriptcat background script that keeps running", expected: "scriptcat-userscript" },
  { request: "run the delivery loop for issue 12", expected: "delivery-loop" },
  { request: "render a deterministic remotion video", expected: "remotion-production" },
  { request: "add a scientific figure to the paper", expected: "scientific-figures" },
];

/** Requests no AzSkills workflow claims. None may reach the floor. */
const unrelated: readonly string[] = [
  "chrome extension with manifest v3",
  "refactor the database layer",
  "fix a bug in a Python script",
  "deploy the app to production",
  "upgrade node to the latest version",
  "why is my git rebase failing",
  "parse a CSV file",
  "rename this variable",
];

const top = (request: string) => routeQuery(index, request, 1)[0];

const pad = (text: string, width: number): string =>
  text.length >= width ? text.slice(0, width - 2) + ".." : text + " ".repeat(width - text.length);

const failures: string[] = [];
const rows: string[] = [];

const heading = (text: string): void => {
  rows.push("");
  rows.push(text);
};

heading("Covered requests                                  best match              score  loads  verdict");
let loadable = 0;
for (const { request, expected } of covered) {
  const match = top(request);
  const score = match?.score ?? 0;
  const module = match?.entry.module ?? "-";
  const loads = score >= WORKFLOW_CONFIDENCE;
  let verdict = "falls back";
  if (loads) {
    verdict = module === expected ? "loaded" : "WRONG WORKFLOW";
    if (module !== expected) failures.push(`${JSON.stringify(request)} loads ${module}, expected ${expected}`);
    else loadable += 1;
  }
  rows.push(
    `  ${pad(request, 48)}${pad(module, 24)}${pad(String(score), 7)}${pad(loads ? "yes" : "no", 7)}${verdict}`,
  );
}

heading("Unrelated requests                                 best match              score  loads  verdict");
let leaked = 0;
for (const request of unrelated) {
  const match = top(request);
  const score = match?.score ?? 0;
  const module = match?.entry.module ?? "-";
  const loads = score >= WORKFLOW_CONFIDENCE;
  if (loads) {
    leaked += 1;
    failures.push(`${JSON.stringify(request)} reaches the floor via ${module}`);
  }
  rows.push(
    `  ${pad(request, 48)}${pad(module, 24)}${pad(String(score), 7)}${pad(loads ? "yes" : "no", 7)}${loads ? "LEAKED" : "refused"}`,
  );
}

console.log(`Routing confidence calibration (catalogue ${index.version}, ${index.entries.length} entries)`);
console.log(`Floor: ${WORKFLOW_CONFIDENCE} — azskills_apply hands over a contract at or above this score only.`);
console.log(rows.join("\n"));
console.log("");
console.log(`Covered requests that load their own workflow: ${loadable} of ${covered.length}.`);
console.log(`Unrelated requests that reach the floor: ${leaked} of ${unrelated.length}.`);

if (failures.length > 0) {
  console.error("");
  console.error("Routing confidence calibration failed:");
  for (const failure of failures) console.error("  - " + failure);
  process.exit(1);
}

console.log("");
console.log("Separated: no unrelated request loads a workflow, and every load is the expected workflow.");
