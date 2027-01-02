import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inspectNotes, notesRoot } from "../../engineering/scripts/notes.ts";
import type { NoteSnapshot } from "../../engineering/scripts/notes.ts";
import { context, isRecord, readStdin, type HookResult } from "./hook-result.ts";

const pluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const workflow = path.join(pluginRoot, "plugins/engineering/references/workflow.md");
const helper = path.join(pluginRoot, "plugins/engineering/scripts/notes.ts");

interface Baseline {
  readonly snapshot: NoteSnapshot;
  readonly repairOffered: boolean;
}

export function workflowContext(event: string, automaticGoal: boolean, bundledNotes = true, child = event === "SubagentStart"): string {
  return [
    "ENGINEERING WORKFLOW: Read " + JSON.stringify(workflow) + " before substantive engineering work.",
    "DELIVERY DEFAULT: For authorized repository implementation, proactively use the issue -> task branch -> scored independent review -> PR -> squash merge -> post-merge acceptance route without waiting for the user to name those steps. Initialize/resume azflow and record original acceptance criteria plus version/tag decisions; read-only, review-only and explicit local-only requests keep their scope. Use Refs #N, never automatic issue-closing keywords. Before every score, run azflow review-open, read its file-sensitive EGM reviewer plan, and spawn every listed bundled persona in a separate fresh context; each reviewer must first read its listed instruction file and inspect repository artifacts and the cumulative task diff. Attest only actual results and require complete role coverage; never replace dispatch with a single generic reviewer or a claimed plugin installation. Publish every review round with score/findings/evidence to the PR or linked issue. Merge is not completion: keep the issue open, run acceptance on the fetched base, and create further PRs against the same issue until it passes. A blocked remote step pauses only that step: preserve the exact retry command, continue safe local edits/tests, and never treat interruption, missing metadata or stale coordination state as revocation of local repair authority. Publishing packages, deploying, creating remote tags or destructive remote operations still require authorization.",
    "Decision notes are adapted from https://github.com/czm15053/write-notes-like-deepseek (source details ship with the workflow).",
    "For a nontrivial decision, first search existing active decision records/ADRs and relevant docs. Update the authoritative document; add a decision record only for durable rationale not already maintained there. Usage docs own current behavior; decision records own why and tradeoffs. Link instead of duplicating content; neither is a mandatory output of every change. Default new records to docs/decisions; preserve existing conventions, legacy .agents/notes, and explicit AGENT_NOTE_ROOT. Skip mechanical edits.",
    bundledNotes
      ? "After changing bundled-schema notes, run node " + JSON.stringify(helper) + " verify from the project root. For a different ADR schema, set AZSKILLS_NOTE_VALIDATION=external and use its existing validator."
      : "AZSKILLS_NOTE_VALIDATION=external: bundled-schema checks are disabled. Preserve the repository ADR convention and run its existing validator after changing notes.",
    child
      ? "You are a delegated agent: contribute to the parent's goal; do not create or replace a native goal."
      : automaticGoal
        ? "AUTOMATIC GOAL SELECTION: Before substantive work on the current request, assess whether its dependent stages, migration scope, investigation/repair, or cross-turn duration warrant a native Codex goal. A simple answer, read-only spot check, or small local edit does not. Reassess if discovered scope grows. When warranted, call get_goal, then directly call create_goal if no unfinished goal exists; do not ask the user to manually enable Goal mode. Reuse a matching active goal; never overwrite another unfinished goal or silently resume a paused one. Follow higher-priority tool restrictions; if native tools are unavailable or disallowed, use a normal plan and disclose material continuity limits. Honor explicit opt-outs, pause, stop, and cancellation; delegated agents never create competing goals. SessionStart without a task does not authorize an empty goal."
        : "Automatic goal selection is disabled by AZSKILLS_AUTO_GOAL=0. Do not start a goal automatically; preserve explicit user control of existing goals.",
    !child && automaticGoal
      ? 'NATIVE GOAL DEFAULT: Use no plugin-set token limit for every new goal, including a new task after the previous goal is complete. Create it as create_goal({"objective":"<goal contract>"}). Omit token_budget entirely; no numeric or string substitute, null, previous budget, or local azflow pass/recovery budget. Check the successful result: if tokenBudget is set, report the unexpected limit rather than claiming the goal is unbudgeted or repeatedly creating replacements. This does not change host limits or local stall and stop conditions.'
      : "",
    !child && automaticGoal
      ? "GOAL CONTRACT: Translate informal requests semantically using repository evidence, not keyword replacement. Write one concise objective: Outcome: <action + component + observable result>; Scope: <owned paths and non-goals>; Constraints: <compatibility and authorization>; Done when: <observable acceptance criteria>; Verify: <exact commands/artifacts and expected results>; Next: <smallest executable step>; Stop when: <completion, user stop, external blocker, or bounded no-progress budget>. Keep unknown facts explicit; do not invent commands, issue IDs, or results. Preserve manual criteria rather than weakening them to file-existence checks. Notes, plans, repeated tests, and next-step rewrites alone are not verified state progress. Use one bounded diagnostic attempt, then report the blocker instead of automatically resuming, replacing, or extending a stalled goal. Prefer the shortest verified repair path, not a longer terminology-heavy plan."
      : "",
  ].join("\n");
}

function statePath(cwd: string, session: string): string {
  const key = createHash("sha256").update(cwd + "\0" + session).digest("hex");
  return path.join(process.env.PLUGIN_DATA || tmpdir(), "azskills-engineering", key + ".json");
}

async function save(file: string, baseline: Baseline): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const temporary = file + "." + randomUUID() + ".tmp";
  await writeFile(temporary, JSON.stringify(baseline), { mode: 0o600 });
  await rename(temporary, file);
}

async function load(file: string): Promise<Baseline | null> {
  const text = await readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (text === null) return null;
  const value: unknown = JSON.parse(text);
  if (!isRecord(value) || !isRecord(value.snapshot) || !isRecord(value.snapshot.files)
    || !Object.values(value.snapshot.files).every((hash) => typeof hash === "string")
    || !Array.isArray(value.snapshot.errors) || !value.snapshot.errors.every((error) => typeof error === "string")
    || typeof value.repairOffered !== "boolean") throw new Error("Invalid engineering note baseline");
  return value as unknown as Baseline;
}

export async function runWorkflowHook(input: unknown): Promise<HookResult> {
  if (!isRecord(input) || typeof input.hook_event_name !== "string") return {};
  const event = input.hook_event_name;
  if (!["SessionStart", "UserPromptSubmit", "SubagentStart", "Stop"].includes(event)) return {};
  const cwd = typeof input.cwd === "string" && path.isAbsolute(input.cwd) ? path.resolve(input.cwd) : null;
  const session = typeof input.session_id === "string" && input.session_id.trim() ? input.session_id : null;
  const childId = typeof input.agent_id === "string" && input.agent_id.trim() ? input.agent_id : null;
  if (cwd !== null && childId !== null) {
    const marker = statePath(cwd, childId) + ".child";
    await mkdir(path.dirname(marker), { recursive: true, mode: 0o700 });
    await writeFile(marker, "child", { mode: 0o600 });
  }
  const persistedChild = cwd !== null && session !== null
    && await readFile(statePath(cwd, session) + ".child", "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    }) === "child";
  if (event === "SubagentStart" || Boolean(input.agent_id) || persistedChild) {
    if (event !== "Stop") return context(event, workflowContext(event, false, process.env.AZSKILLS_NOTE_VALIDATION !== "external", true));
    return {};
  }
  const contextResult = event !== "Stop"
    ? context(event, workflowContext(event, process.env.AZSKILLS_AUTO_GOAL !== "0", process.env.AZSKILLS_NOTE_VALIDATION !== "external"))
    : {};
  if (process.env.AZSKILLS_NOTE_VALIDATION === "external") return contextResult;
  if (cwd === null || session === null) return contextResult;
  const file = statePath(cwd, session);
  if (event !== "Stop") {
    if (event === "UserPromptSubmit" || await load(file) === null) {
      await save(file, { snapshot: await inspectNotes(notesRoot(cwd)), repairOffered: false });
    }
    return contextResult;
  }
  const baseline = await load(file);
  if (baseline === null) return contextResult;
  const current = await inspectNotes(notesRoot(cwd));
  const previous = new Set(baseline.snapshot.errors);
  const introduced = current.errors.filter((error) => !previous.has(error));
  if (introduced.length === 0) return contextResult;
  const diagnostic = "Engineering decision-note validation found new errors:\n" + introduced.slice(0, 20).join("\n")
    + "\nRepair the affected notes, then run node " + JSON.stringify(helper) + " verify. Do not create a note for a mechanical edit.";
  if (baseline.repairOffered || input.stop_hook_active === true) {
    return { stderr: diagnostic + "\nRepair interruption already used; report unresolved note validation instead of looping." };
  }
  await save(file, { ...baseline, repairOffered: true });
  return { stdout: { decision: "block", reason: diagnostic } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await runWorkflowHook(JSON.parse(await readStdin()) as unknown);
    if (result.stdout !== undefined) process.stdout.write(JSON.stringify(result.stdout) + "\n");
    if (result.stderr !== undefined) process.stderr.write(result.stderr + "\n");
  } catch (error) {
    process.stderr.write("Engineering workflow hook warning: " + (error instanceof Error ? error.message : String(error)) + "\n");
  }
}
