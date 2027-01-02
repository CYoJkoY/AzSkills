#!/usr/bin/env node
/*
 * azflow - the delivery loop command line.
 *
 * One agent owns judgment and execution. This tool owns the shared record:
 * which tasks exist, which touch scopes are leased, which worktree each task
 * uses, how a review scored, and whether an auto-merge may proceed. It never
 * spawns a sub-agent; it opens a short-lived review window so the independent
 * reviewers can, and concurrency comes from independent task branches.
 */
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { cleanupDelivery } from "./cleanup.ts";
import path from "node:path";
import process from "node:process";
import {
  branchCommits,
  checkBranch,
  checkPullRequest,
  commitWithMessage,
  currentBranch,
  defaultBranch,
  diffAddedLines,
  diffFiles,
  ghAvailable,
  git,
  gitPush,
  hasStagedChanges,
  issueCreate,
  issueComment,
  issueNumberFromUrl,
  issueViewState,
  prChecks,
  prComment,
  prComments,
  prCreate,
  prEdit,
  prMerge,
  prReady,
  prView,
  remoteBranchExists,
  runShell,
  revParse,
  stagedPaths,
  worktreeAddNew,
  worktreeRemove,
} from "./externals.ts";
import type { BranchCommit } from "./externals.ts";
import { publicationViolation, requirePublic } from "./publication.ts";
import { isAcceptancePlan } from "./acceptance.ts";
import { finishIssueAcceptance, recordAcceptancePlan } from "./acceptance-cli.ts";
import {
  DEFAULT_PERMISSION_NOTICE,
  buildCommitMessage,
  buildPullRequestBody,
  buildPullRequestTitle,
  parseCommitHeader,
  validateCommitMessage,
  validatePullRequestBody,
  validatePullRequestTitle,
} from "./message.ts";
import type { PullRequestCommit, PullRequestDimension } from "./message.ts";
import { mergeFindings, scanDiff } from "./scan.ts";
import { asciiIssues } from "./message.ts";
import type { Finding, ReviewInput, ScoreResult } from "./score.ts";
import type { ReviewCommentExpectation } from "./score.ts";
import { DEFAULT_POLICY, renderReport, scoreReview, validateReviewComment } from "./score.ts";
import {
  DEFAULT_CONFIG,
  findTask,
  findTaskByPr,
  flowRoot,
  issueLease,
  isRecord,
  leaseAlive,
  makeTask,
  newTaskId,
  planWaves,
  readState,
  requireState,
  reviewWindowPath,
  reviewsRoot,
  slugify,
  statePath,
  touch,
  touchConflict,
  matchesAny,
  withLock,
  worktreesRoot,
  writeState,
} from "./state.ts";
import type { FlowState, ReviewRecord, ReviewWindow, Task } from "./state.ts";
import { detectDrift, driftSummary, openTasks } from "./continuity.ts";
import { nextDeliveryAction } from "./next-action.ts";
import {
  DEFAULT_MAX_ITERATIONS,
  DEFAULT_MAX_NO_PROGRESS,
  MAX_DRIFT_REOPENS,
  MAX_PROGRESS_ENTRIES,
  createGoal,
  findGoalProject,
  goalPath,
  goalCompass,
  nextStepFor,
  progressMarker,
  pushBlocker,
  readGoal,
  removeTerminalGoal,
  updateGoal,
} from "./goal.ts";
import type { GoalState } from "./goal.ts";
import { describeDoneWhen, verifyDoneWhen } from "./goal-verify.ts";
import { CONFIG_KEYS, applyConfigPatch } from "./config.ts";
import { cleanReviewStreak, reviewConverged } from "./review-progress.ts";
import { createEgmReviewPlan, EGM_PERSONAS, missingEgmReviewers } from "./egm-review.ts";

interface Args {
  readonly command: string;
  readonly positionals: string[];
  readonly options: Map<string, string[]>;
  readonly flags: Set<string>;
}

function parseArgs(argv: readonly string[]): Args {
  const options = new Map<string, string[]>();
  const flags = new Set<string>();
  const positionals: string[] = [];
  let command = "";
  let index = 0;
  while (index < argv.length) {
    const token = argv[index];
    if (token === undefined) break;
    if (token.startsWith("--")) {
      const name = token.slice(2);
      const next = argv[index + 1];
      // A `--no-<thing>` switch never takes a value, so `claim --no-issue T-0001`
      // keeps the task id positional instead of swallowing it.
      if (next !== undefined && !next.startsWith("--") && !name.startsWith("no-")) {
        const list = options.get(name) ?? [];
        list.push(next);
        options.set(name, list);
        index += 2;
        continue;
      }
      flags.add(name);
      index += 1;
      continue;
    }
    if (command === "") command = token;
    else positionals.push(token);
    index += 1;
  }
  return { command, positionals, options, flags };
}

const lastValue = (args: Args, name: string): string | undefined => {
  const list = args.options.get(name);
  return list === undefined || list.length === 0 ? undefined : list[list.length - 1];
};

const allValues = (args: Args, name: string): string[] => args.options.get(name) ?? [];

const projectRoot = (args: Args): string => path.resolve(lastValue(args, "project") ?? process.cwd());

const nowIso = (): string => new Date().toISOString();

const print = (value: string): void => {
  process.stdout.write(value.endsWith("\n") ? value : value + "\n");
};

const printJson = (value: unknown): void => {
  print(JSON.stringify(value, null, 2));
};

function assertGitRepo(project: string): void {
  const root = git(["rev-parse", "--show-toplevel"], { cwd: project });
  if (root.status !== 0) throw new Error(project + " is not inside a git repository");
}

async function ensureIgnored(project: string): Promise<void> {
  const directory = flowRoot(project);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, ".gitignore"), "*\n", "utf8");
}

/**
 * Static checks the ledger should run before every commit. Explicit `--check`
 * flags win; otherwise a repository that names its own scripts gets them for
 * free, so a commit cannot land on a red tree by neglect.
 */
async function detectChecks(project: string): Promise<string[]> {
  const text = await readFile(path.join(project, "package.json"), "utf8").catch(() => null);
  if (text === null) return [];
  let scripts: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(text) as unknown;
    if (isRecord(parsed) && isRecord(parsed.scripts)) scripts = parsed.scripts;
  } catch {
    return [];
  }
  return ["typecheck", "lint"]
    .filter((name) => typeof scripts[name] === "string")
    .map((name) => "npm run " + name);
}

async function init(args: Args): Promise<void> {
  const project = projectRoot(args);
  assertGitRepo(project);
  const existing = await readState(project);
  if (existing !== null) {
    print("azflow already initialized at " + statePath(project));
    printJson({ base: existing.config.base, tasks: existing.tasks.length });
    return;
  }
  await ensureIgnored(project);
  const base = lastValue(args, "base") ?? defaultBranch(project);
  const requested = allValues(args, "check");
  const state: FlowState = {
    schemaVersion: 1,
    config: {
      ...DEFAULT_CONFIG,
      base,
      maxParallel: Number(lastValue(args, "max-parallel") ?? DEFAULT_CONFIG.maxParallel),
      autonomy: lastValue(args, "autonomy") === "manual" ? "manual" : "full",
      checks: requested.length > 0 ? requested : await detectChecks(project),
    },
    sequence: 0,
    tasks: [],
  };
  await writeState(project, state);
  print("Initialized .azflow at " + flowRoot(project));
  printJson(state.config);
}

async function add(args: Args): Promise<void> {
  const project = projectRoot(args);
  const title = args.positionals.join(" ").trim();
  if (title === "") throw new Error("add requires a task title");
  const touchScopes = allValues(args, "touch").map((value) => value.replace(/\\/g, "/"));
  if (touchScopes.length === 0) throw new Error("add requires at least one --touch glob");
  const result = await withLock(project, async (state) => {
    const id = newTaskId(state);
    const task = makeTask(id, title, touchScopes);
    task.dependsOn = allValues(args, "dep");
    const issue = lastValue(args, "issue");
    task.issue = issue === undefined ? null : Number(issue);
    task.notes = lastValue(args, "notes") ?? "";
    for (const dependency of task.dependsOn) findTask(state, dependency);
    state.tasks.push(task);
    return task;
  });
  printJson(result);
}

/** Deterministic default issue body, so creating an issue needs no prompt. */
function issueBody(task: Task): string {
  const dependencies =
    task.dependsOn.length === 0 ? "None" : task.dependsOn.map((id) => "- " + id).join("\n");
  return [
    "Task: " + task.id,
    "",
    "## Goal",
    "",
    task.notes.trim() === "" ? task.title : task.notes.trim(),
    "",
    "## Touch scopes",
    "",
    ...task.touch.map((scope) => "- `" + scope + "`"),
    "",
    "## Dependencies",
    "",
    dependencies,
    "",
    "## Acceptance",
    "",
    "- Every changed file stays inside the declared touch scopes.",
    "- The project verification command exits 0 and its output is recorded in the review.",
    "- The final pull request head has a scored review covering the cumulative branch diff and scores strictly above the configured threshold.",
  ].join("\n");
}

/**
 * The review record holds the facts the pull request body cites: the command
 * that ran, its exit code, the probe results, and the dimension verdicts. The
 * body is rebuilt from that file rather than from prose the model remembers.
 */
interface ReviewFacts {
  readonly staticChecks: string;
  readonly staticRecorded: boolean;
  readonly staticGreen: boolean;
  readonly sawReview: boolean;
  readonly runtimeChecks: string;
  readonly unverified: string;
  readonly dimensions: PullRequestDimension[];
  readonly verdict: "PASS" | "FAIL";
  readonly round: number;
}

/** Review dimensions carry their own ids; map them onto the four audit rows. */
const DIMENSION_ALIASES: Record<string, string> = {
  correctness: "correctness",
  performance: "performance",
  discipline: "compatibility",
  compatibility: "compatibility",
  readability: "readability",
};

const firstLine = (text: string): string | null => {
  const line = text
    .split(/\r?\n/)
    .map((item) => item.trim())
    .find((item) => item !== "");
  return line ?? null;
};

const isAscii = (text: string): boolean => asciiIssues(text).length === 0;

async function reviewFacts(project: string, task: Task): Promise<ReviewFacts> {
  const record = task.review;
  const pending: ReviewFacts = {
    staticChecks:
      "Not recorded yet; `azflow review` writes the command and its exit code, and `azflow ship` refreshes this body before merging.",
    staticRecorded: false,
    staticGreen: false,
    sawReview: false,
    runtimeChecks: "Not recorded yet.",
    unverified: "Review not recorded yet.",
    dimensions: [],
    verdict: "FAIL",
    round: 1,
  };
  if (record === null) return pending;

  const file = path.join(reviewsRoot(project), task.id + "-r" + String(record.round) + ".json");
  const text = await readFile(file, "utf8").catch(() => null);
  if (text === null) return { ...pending, verdict: record.verdict, round: record.round };
  let input: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(text) as unknown;
    const candidate = isRecord(parsed) ? parsed.input : null;
    if (isRecord(candidate)) input = candidate;
  } catch {
    input = {};
  }

  const verification = isRecord(input.verification) ? input.verification : null;
  const command = typeof verification?.command === "string" ? verification.command.trim() : "";
  const exitCode = typeof verification?.exitCode === "number" ? verification.exitCode : null;
  const staticChecks =
    command === ""
      ? "No verification command was recorded; a review without one cannot pass."
      : "`" + command + "` (exit " + String(exitCode ?? "unknown") + ")";

  const probes = Array.isArray(input.probes) ? input.probes.filter(isRecord) : [];
  const passed = probes.filter((probe) => probe.status === "passed").length;
  const notApplicable = probes.filter((probe) => probe.status === "na").length;
  const runtimeChecks =
    probes.length === 0
      ? "N/A - no runtime probe was recorded."
      : String(passed) + " of " + String(probes.length) + " recorded probes passed, " +
        String(notApplicable) + " not applicable.";

  const rawDimensions = Array.isArray(input.dimensions) ? input.dimensions.filter(isRecord) : [];
  const mapped = new Map<string, PullRequestDimension>();
  for (const entry of rawDimensions) {
    const id = typeof entry.id === "string" ? entry.id : "";
    const target = DIMENSION_ALIASES[id];
    if (target === undefined || mapped.has(target)) continue;
    const status = entry.status === "pass" ? "PASS" : entry.status === "fail" ? "FAIL" : "N/A";
    const note =
      typeof entry.note === "string" && entry.note.trim() !== ""
        ? entry.note.trim()
        : "recorded without a note";
    mapped.set(target, { id: target, status, note });
  }

  const green = command !== "" && exitCode === 0;
  return {
    staticChecks,
    // A passing command with exit 0 is the only evidence strong enough to open
    // the pull request; a red run may still be reviewed, then fixed and recorded.
    staticRecorded: green,
    staticGreen: green,
    sawReview: true,
    runtimeChecks,
    unverified: "None - every assertion above was recorded locally.",
    dimensions: [...mapped.values()],
    verdict: record.verdict,
    round: record.round,
  };
}

function guardText(text: string, fallback: string): string {
  return isAscii(text) ? text : fallback;
}

function summaryCommits(commits: readonly BranchCommit[]): PullRequestCommit[] {
  return commits.map((commit) => {
    const header = guardText(commit.header, "(non-ASCII header omitted)");
    const note = firstLine(commit.body);
    return {
      sha: commit.sha,
      header,
      note:
        note === null
          ? "Changes stay inside the task's declared touch scopes."
          : guardText(note, "See the commit message for the detailed note."),
    };
  });
}

function guaranteesFor(commits: readonly BranchCommit[]): string {
  const breaking = commits
    .map((commit) => parseCommitHeader(commit.header))
    .filter((header): header is NonNullable<typeof header> => header !== null && header.breaking);
  const first = breaking[0];
  if (first === undefined) {
    return "No commit header carries a breaking marker; public APIs, configuration keys, and defaults stay as they were.";
  }
  return "Breaking change declared in `" + guardText(first.subject, "(non-ASCII subject omitted)") +
    "`; the BREAKING CHANGE footer carries the migration path.";
}

function dependenciesFor(commits: readonly BranchCommit[]): string {
  const build = commits.some((commit) => parseCommitHeader(commit.header)?.type === "build");
  return build
    ? "A build or dependency commit is on this branch; its diff carries the version pins."
    : "No build or dependency commit on this branch; the lockfile is unchanged by this task.";
}

/** The deterministic pull request title and body for a task at its current head. */
async function pullRequestContent(
  project: string,
  state: FlowState,
  task: Task,
  commits: readonly BranchCommit[],
  issue: number,
): Promise<{
  title: string;
  body: string;
  verdict: "PASS" | "FAIL";
  staticRecorded: boolean;
  staticGreen: boolean;
  sawReview: boolean;
}> {
  const facts = await reviewFacts(project, task);
  const issueSummary = guardText(
    task.notes.trim() === "" ? task.title : task.notes.trim(),
    "See the linked issue for the objective and the technical driver.",
  ).replace(/\s+/g, " ");
  const body = buildPullRequestBody({
    issueId: issue,
    base: state.config.base,
    issueSummary: /[.!?]$/.test(issueSummary) ? issueSummary : issueSummary + ".",
    commits: summaryCommits(commits),
    guarantees: guaranteesFor(commits),
    staticChecks: facts.staticChecks,
    runtimeChecks: facts.runtimeChecks,
    unverified: facts.unverified,
    dependencies: dependenciesFor(commits),
    dimensions: facts.dimensions,
    verdict: facts.verdict,
    blocking: facts.verdict === "PASS" ? [] : ["The latest review record does not pass yet; re-run `azflow review`."],
    round: facts.round,
    cleanStreak: task.review?.cleanStreak ?? 0,
    requiredCleanReviews: state.config.requiredCleanReviews ?? 1,
    stackedOn: null,
    permission: DEFAULT_PERMISSION_NOTICE,
  });

  // The title follows the branch's own commits: `azflow commit` already forces a
  // conventional header, so the earliest one names what this branch delivers.
  const derived = commits
    .map((commit) => parseCommitHeader(commit.header))
    .find((header) => header !== null) ?? null;
  const title =
    derived === null
      ? task.title
      : buildPullRequestTitle({
          type: derived.type,
          scope: derived.scope,
          subject: derived.subject,
          issueId: issue,
          breaking: derived.breaking,
        });
  return {
    title,
    body,
    verdict: facts.verdict,
    staticRecorded: facts.staticRecorded,
    staticGreen: facts.staticGreen,
    sawReview: facts.sawReview,
  };
}

function bodyFromArgs(args: Args, project: string, fallback: string): Promise<string> {
  const file = lastValue(args, "body-file");
  if (file !== undefined) return readFile(path.resolve(project, file), "utf8");
  const inline = lastValue(args, "body");
  return Promise.resolve(inline ?? fallback);
}



/** The implementer of a task: the identity recorded when it was claimed. */
function implementerOf(task: Task): string | null {
  return task.owner ?? task.lease?.owner ?? null;
}

async function commit(args: Args): Promise<void> {
  const project = projectRoot(args);
  const id = args.positionals[0];
  if (id === undefined) throw new Error("commit requires a task id");
  const type = lastValue(args, "type");
  const scope = lastValue(args, "scope");
  const subject = lastValue(args, "subject");
  const body = lastValue(args, "body");
  const breaking = lastValue(args, "breaking");
  if (type === undefined || scope === undefined || subject === undefined) {
    throw new Error("commit requires --type <type> --scope <scope> --subject \"<imperative subject>\"");
  }
  const state = await requireState(project);
  const task = findTask(state, id);
  if (task.worktree === null || task.branch === null) {
    throw new Error(id + " has no claimed worktree; run 'azflow claim " + id + "' first");
  }
  if (currentBranch(task.worktree) !== task.branch) {
    throw new Error("worktree HEAD is not on " + task.branch);
  }
  if (!hasStagedChanges(task.worktree)) {
    throw new Error("staging area is empty; stage the change first, then commit it as one reviewable stage");
  }
  const staged = stagedPaths(task.worktree);
  const outside = staged.filter((file) => !matchesAny(file, task.touch));
  if (outside.length > 0) {
    process.stderr.write(
      "staged path(s) outside the declared touch scopes: " + outside.join(", ") +
        "\nupdate the task's touch scopes only through a new task boundary, or unstage the path\n",
    );
    process.exitCode = 2;
    return;
  }
  // The standard refuses to name a stage that has not passed the local static
  // checks, so the checks run here rather than after the commit exists.
  const checks = args.flags.has("skip-check") ? [] : state.config.checks;
  if (checks.length === 0 && !args.flags.has("skip-check")) {
    process.stderr.write(
      "no static checks are configured; initialize with --check \"<cmd>\" or explicitly pass --skip-check\n",
    );
    process.exitCode = 2;
    return;
  }
  const ran: { command: string; status: number }[] = [];
  for (const command of checks) {
    const result = runShell(command, task.worktree);
    ran.push({ command, status: result.status });
    if (result.status !== 0) {
      const tail = [result.stdout, result.stderr]
        .filter((part) => part.trim() !== "")
        .join("\n")
        .trim()
        .split(/\r?\n/)
        .slice(-20)
        .join("\n");
      process.stderr.write(
        "static check failed: " + command + " (exit " + String(result.status) + ")\n" +
          (tail === "" ? "" : tail + "\n") +
          "no commit message is produced from a red tree; fix the check, or pass --skip-check to record why it is skipped\n",
      );
      process.exitCode = 2;
      return;
    }
  }
  const message = buildCommitMessage({
    type,
    scope,
    subject,
    body: body ?? null,
    breaking: breaking ?? null,
    issueId: task.issue,
  });
  const check = validateCommitMessage(message, { issueId: task.issue });
  if (check.violations.length > 0) {
    process.stderr.write(check.violations.join("\n") + "\n");
    process.exitCode = 2;
    return;
  }
  commitWithMessage(task.worktree, message);
  const headSha = revParse(task.worktree, "HEAD");
  await withLock(project, async (fresh) => {
    const stored = findTask(fresh, id);
    if (stored.review !== null) stored.review = { ...stored.review, cleanStreak: 0 };
    stored.updatedAt = nowIso();
  });
  const autoPush = !args.flags.has("no-push") &&
    !["1", "true"].includes((process.env.AZFLOW_NO_AUTO_PUSH ?? "").toLowerCase());
  let pushed = true;
  let pushError: string | null = null;
  if (autoPush) {
    try {
      gitPush(task.worktree, state.config.remote, task.branch, state.config.base);
    } catch (error) {
      pushed = false;
      pushError = error instanceof Error ? error.message : String(error);
    }
  }
  printJson({
    task: id,
    branch: task.branch,
    header: message.split("\n")[0],
    checks: ran,
    headSha,
    pushed,
    pushError,
  });
  if (!pushed) {
    process.stderr.write(
      "the commit was recorded, but pushing " + task.branch + " failed; retry: azflow push " + id + "\n",
    );
    process.exitCode = 1;
  }
}

/**
 * Pushes the task branch after a commit whose upload failed, or explicitly when
 * automatic pushes were disabled. It never moves a commit, so a rejected push
 * only needs to be retried.
 */
async function push(args: Args): Promise<void> {
  const project = projectRoot(args);
  const id = args.positionals[0];
  if (id === undefined) throw new Error("push requires a task id");
  const state = await requireState(project);
  const task = findTask(state, id);
  if (task.worktree === null || task.branch === null) {
    throw new Error(id + " has no claimed worktree; run 'azflow claim " + id + "' first");
  }
  if (currentBranch(task.worktree) !== task.branch) {
    throw new Error("worktree HEAD is not on " + task.branch);
  }
  const headSha = revParse(task.worktree, "HEAD");
  try {
    gitPush(task.worktree, state.config.remote, task.branch, state.config.base);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(
      "pushing " + task.branch + " to " + state.config.remote + " failed: " + message +
        "\nthe local commit is kept; retry: azflow push " + id + "\n",
    );
    process.exitCode = 1;
    return;
  }
  printJson({ task: id, branch: task.branch, remote: state.config.remote, headSha, pushed: true });
}

async function issue(args: Args): Promise<void> {
  const project = projectRoot(args);
  const id = args.positionals[0];
  if (id === undefined) throw new Error("issue requires a task id");
  const state = await requireState(project);
  const task = findTask(state, id);
  if (task.issue !== null) throw new Error(id + " already has issue #" + String(task.issue));
  const body = await bodyFromArgs(args, project, issueBody(task));
  const url = issueCreate(project, { title: task.title, body, labels: allValues(args, "label") });
  const number = issueNumberFromUrl(url);
  if (number === null) throw new Error("could not read the issue number from " + url);
  await withLock(project, async (fresh) => {
    const stored = findTask(fresh, id);
    stored.issue = number;
    touch(stored);
  });
  printJson({ task: id, issue: number, url });
}

/**
 * Gives a task its linked issue, creating one when the ledger has none.
 *
 * The issue used to be a separate step the model had to remember, and a
 * forgotten step produced a branch whose commits carried no `Refs: #<n>` and a
 * pull request that closed nothing; the failure only surfaced at the final ship
 * gate, long after the work was done. `claim` and `pr` both call this, so the
 * number exists before the first commit needs it. `--issue <n>` attaches an
 * issue that already exists on the tracker, `--no-issue` leaves the task
 * unlinked on purpose.
 */
async function ensureIssue(project: string, id: string, args: Args): Promise<number | null> {
  const state = await requireState(project);
  const task = findTask(state, id);
  if (task.issue !== null) return task.issue;
  const explicit = lastValue(args, "issue");
  let number: number;
  if (explicit !== undefined) {
    const parsed = Number(explicit);
    if (!Number.isInteger(parsed) || parsed <= 0) throw new Error("--issue needs a positive issue number");
    number = parsed;
  } else if (args.flags.has("no-issue")) {
    return null;
  } else {
    const url = issueCreate(project, { title: task.title, body: issueBody(task), labels: allValues(args, "label") });
    const created = issueNumberFromUrl(url);
    if (created === null) throw new Error("could not read the issue number from " + url);
    number = created;
    // A note, not a result: stdout stays the machine-readable record callers parse.
    process.stderr.write("opened issue #" + String(number) + " for " + id + ": " + url + "\n");
  }
  await withLock(project, async (fresh) => {
    const stored = findTask(fresh, id);
    if (stored.issue === null) stored.issue = number;
    touch(stored);
  });
  return number;
}

async function syncIssueLink(
  project: string,
  state: FlowState,
  task: Task,
  prNumber: number,
  dryRun: boolean,
): Promise<{ linked: boolean; detail: string }> {
  if (task.issue === null) return { linked: false, detail: "no linked issue" };
  const pr = prView(project, prNumber);
  checkPullRequest(pr);
  const marker = "Refs #" + String(task.issue);
  if (new RegExp(marker + "(?![0-9])").test(pr.body) && validatePullRequestBody(pr.body, { issueId: task.issue }).violations.length === 0) {
    return { linked: true, detail: marker + " in the body" };
  }
  const head = task.branch ?? pr.headRefOid;
  const commits = branchCommits(project, state.config.base, head);
  const content = await pullRequestContent(project, state, task, commits, task.issue);
  if (dryRun) {
    const predicted = new RegExp(marker + "(?![0-9])").test(content.body);
    return {
      linked: predicted,
      detail: predicted
        ? "body lacks " + marker + "; ship will restore it before merging"
        : "body lacks " + marker + "; generated body could not restore it",
    };
  }
  try {
    prEdit(project, prNumber, { body: content.body });
  } catch (error) {
    throw new Error(
      "could not repair the pull request body with " + marker + ": " +
        (error instanceof Error ? error.message : String(error)),
    );
  }
  return { linked: true, detail: "restored " + marker };
}

/**
 * Why a claim must be refused, or null when it may proceed. Shared by the
 * preflight and the locked write so an issue is never opened for a task that
 * cannot start.
 */
function claimBlocker(state: FlowState, task: Task, now: number): string | null {
  const pending = task.dependsOn.filter((dependency) => findTask(state, dependency).status !== "merged");
  if (pending.length > 0) return task.id + " depends on unmerged " + pending.join(", ");
  const active = state.tasks.filter(
    (other) => other.id !== task.id && other.status === "active" && leaseAlive(other.lease, now),
  );
  if (task.status !== "active" && active.length >= state.config.maxParallel) {
    return (
      "parallel limit reached (" + String(state.config.maxParallel) + " leases held by " +
      active.map((other) => other.id).join(", ") + ")"
    );
  }
  for (const other of state.tasks) {
    if (other.id === task.id) continue;
    if (other.status !== "active" || !leaseAlive(other.lease, now)) continue;
    const overlap = touchConflict(other.touch, task.touch);
    if (overlap !== null) return task.id + " conflicts with leased task " + other.id + " on " + overlap;
  }
  if (task.status === "merged") return task.id + " is already merged";
  return null;
}

async function openPullRequest(args: Args): Promise<void> {
  const project = projectRoot(args);
  const id = args.positionals[0];
  if (id === undefined) throw new Error("pr requires a task id");
  const state = await requireState(project);
  const task = findTask(state, id);
  if (task.pr !== null) throw new Error(id + " already has PR #" + String(task.pr));
  let created: CreatedPullRequest;
  try {
    created = await createPullRequest(project, state, task, args, !args.flags.has("ready"));
  } catch (error) {
    const exitCode = (error as { exitCode?: unknown }).exitCode;
    // Only validation failures carry an exit code; anything else is a genuine
    // fault and keeps the normal crash path.
    if (typeof exitCode !== "number") throw error;
    process.stderr.write((error instanceof Error ? error.message : String(error)) + "\n");
    process.exitCode = exitCode;
    return;
  }
  if (created.commentError !== null) process.exitCode = 1;
  printJson({
    task: id,
    pr: created.number,
    draft: created.draft,
    url: created.url,
    commentPosted: created.commentPosted,
    commentError: created.commentError,
  });
}

interface CreatedPullRequest {
  readonly number: number;
  readonly draft: boolean;
  readonly url: string;
  readonly commentPosted: boolean;
  readonly commentError: string | null;
}

/**
 * Refuses a preparation step with a specific exit code. Validation failures use
 * 1 or 2 like the command line always has, while a crash stays a crash, so the
 * shared path can serve both `azflow pr` and the automatic open inside `ship`.
 */
function prepFailure(message: string, exitCode: number): Error {
  return Object.assign(new Error(message), { exitCode });
}

/**
 * Publishes a review report only after the deterministic template and recorded
 * round metadata have passed validation. The returned string is the reason a
 * post failed; `null` means the comment is on the pull request.
 */
async function publishReviewReport(
  project: string,
  pr: number,
  body: string,
  expect: ReviewCommentExpectation,
  target: "pr" | "issue" = "pr",
): Promise<string | null> {
  const problems = validateReviewComment(body, expect);
  if (problems.length > 0) {
    return "review report does not match the required template: " + problems.join("; ");
  }
  try {
    if (target === "issue") issueComment(project, pr, body.trimEnd());
    else prComment(project, pr, body.trimEnd());
    return null;
  } catch (error) {
    return "posting the review comment failed: " +
      (error instanceof Error ? error.message : String(error));
  }
}

/**
 * Opens the pull request for a task and records its number. Shared by
 * `azflow pr` and `azflow ship`, because a verified branch must never stall on
 * a missing pull request while `gh pr create` is refused inside the project.
 */
async function createPullRequest(
  project: string,
  state: FlowState,
  task: Task,
  args: Args,
  draft: boolean,
): Promise<CreatedPullRequest> {
  const id = task.id;
  if (task.branch === null) throw new Error(id + " has no branch; run 'azflow claim " + id + "' first");
  const worktree = task.worktree ?? project;
  try {
    gitPush(worktree, state.config.remote, task.branch, state.config.base);
  } catch (error) {
    throw prepFailure(
      "could not push " + task.branch + " to " + state.config.remote + ": " +
        (error instanceof Error ? error.message : String(error)) +
        "\nthe local commits are kept; resolve the error before retrying 'azflow pr " + id + "'\n",
      1,
    );
  }
  if (!remoteBranchExists(project, state.config.remote, task.branch)) {
    throw prepFailure(
      "pushed " + task.branch + ", but " + state.config.remote + "/" + task.branch + " is still missing",
      1,
    );
  }
  // A repair run can reach a branch without ever having had an issue; opening
  // one here keeps the pull request linked instead of failing at the last gate.
  const issue = await ensureIssue(project, id, args);
  if (issue === null) throw new Error(id + " has no issue; a pull request must close one unless --issue supplies it");
  const commits = branchCommits(worktree, state.config.base, task.branch);
  if (commits.length === 0) {
    throw new Error(id + " has no commits ahead of " + state.config.base + "; commit the stage first");
  }
  const generated = await pullRequestContent(project, state, task, commits, issue);
  const title = lastValue(args, "title") ?? generated.title;
  const titleCheck = validatePullRequestTitle(title, { issueId: issue });
  if (titleCheck.violations.length > 0) {
    throw prepFailure(titleCheck.violations.join("\n"), 2);
  }
  const body = await bodyFromArgs(args, project, generated.body);
  // An override may reword the body, but the five-section skeleton is fixed, so
  // a hand-written body is checked with the same rule as a generated one.
  const bodyCheck = validatePullRequestBody(body, { issueId: issue });
  if (bodyCheck.violations.length > 0) {
    throw prepFailure(bodyCheck.violations.join("\n"), 2);
  }
  const blocked = generated.verdict !== "PASS" || !generated.staticRecorded;
  if (blocked && !args.flags.has("allow-unverified")) {
    throw prepFailure(
      !generated.staticGreen && generated.sawReview
        ? "the recorded verification did not exit 0; fix it, re-run the checks, and record a review round with the green run\n"
        : generated.sawReview
          ? "the recorded review does not pass yet; finish the repair rounds before opening the pull request\n"
          : "review is not recorded yet; commit the last stage, run the project checks, then 'azflow review " +
            id +
            " --input <review.json> --scan' before opening the pull request\n",
      1,
    );
  }
  const reviewedHead = revParse(worktree, task.branch);
  if (task.stageReviews[reviewedHead] === undefined) {
    throw prepFailure(
      "branch head has no review record: " + reviewedHead +
        "\nreview the cumulative diff with 'azflow review " + id +
        " --input <review.json> --reviewer <fresh id>' before opening the pull request\n",
      2,
    );
  }
  const url = prCreate(project, {
    title,
    body,
    base: state.config.base,
    head: task.branch,
    draft,
  });
  const number = issueNumberFromUrl(url);
  if (number === null) throw new Error("could not read the pull request number from " + url);
  await withLock(project, async (fresh) => {
    const stored = findTask(fresh, id);
    stored.pr = number;
    touch(stored);
  });
  const reportPath = path.join(
    reviewsRoot(project),
    id + "-r" + String(task.review?.round ?? 0) + ".md",
  );
  const report = await readFile(reportPath, "utf8").catch(() => null);
  const expect = {
    round: task.review?.round ?? 0,
    headSha: task.review?.headSha ?? "",
    taskId: id,
    verdict: task.review?.verdict,
    score: task.review?.score,
  };
  const commentError = report === null
    ? "the recorded review report is missing: " + reportPath
    : await publishReviewReport(project, number, report, expect);
  if (commentError !== null) {
    process.stderr.write("warning: pull request #" + String(number) + " opened, but " + commentError + "\n");
  }
  return { number, draft, url, commentPosted: commentError === null, commentError };
}

async function ready(args: Args): Promise<void> {
  const project = projectRoot(args);
  const id = args.positionals[0];
  if (id === undefined) throw new Error("ready requires a task id");
  const state = await requireState(project);
  const task = findTask(state, id);
  if (task.pr === null) throw new Error(id + " has no pull request");
  prReady(project, task.pr);
  printJson({ task: id, pr: task.pr, draft: false });
}

async function plan(args: Args): Promise<void> {
  const project = projectRoot(args);
  const state = await requireState(project);
  const plan = planWaves(state, Date.now());
  if (args.flags.has("json")) {
    printJson(plan);
    return;
  }
  print("Admission waves (demand-driven, touch-scope disjoint)");
  for (const wave of plan.waves) print("  wave " + String(wave.index) + ": " + wave.tasks.join(", "));
  if (plan.active.length > 0) print("  leased: " + plan.active.join(", "));
  for (const item of plan.blocked) print("  blocked " + item.id + ": " + item.reason);
  for (const conflict of plan.conflicts) print("  overlap " + conflict);
  if (plan.waves.length === 0 && plan.blocked.length === 0) print("  no planned tasks");
}

async function claim(args: Args): Promise<void> {
  const project = projectRoot(args);
  const id = args.positionals[0];
  if (id === undefined) throw new Error("claim requires a task id");
  const owner = lastValue(args, "agent") ?? "primary";
  const preflight = await requireState(project);
  const blocked = claimBlocker(preflight, findTask(preflight, id), Date.now());
  if (blocked !== null) throw new Error(blocked);
  // The linked issue is part of the claim contract, not a separate step to
  // remember: it is what commits cite and what the pull request closes.
  const issue = await ensureIssue(project, id, args);
  if (issue === null) throw new Error(id + " has no issue; claims need one unless --issue supplies it");
  const created = await withLock(project, async (state) => {
    const task = findTask(state, id);
    const now = Date.now();
    const blockedAfter = claimBlocker(state, task, now);
    if (blockedAfter !== null) throw new Error(blockedAfter);
    const base = state.config.base;
    const branch = task.branch ?? "issue/" + id.toLowerCase() + "-" + slugify(task.title);
    const directory = task.worktree ?? path.join(worktreesRoot(project), id);
    await ensureIgnored(project);
    if (task.worktree === null) {
      worktreeAddNew(project, directory, branch, base);
      task.branch = branch;
      task.worktree = directory;
    }
    task.status = "active";
    // Record who implements this task, so a review can prove the reviewer
    // is a different context and not the author of the artifact.
    task.owner = owner;
    issueLease(task, owner, state.config.leaseTtlMinutes);
    touch(task);
    return { id: task.id, branch, worktree: directory, lease: task.lease, owner };
  });
  printJson(created);
}

async function status(args: Args): Promise<void> {
  const project = projectRoot(args);
  const state = await requireState(project);
  const now = Date.now();
  const view = state.tasks.map((task) => ({
    id: task.id,
    status: task.status,
    title: task.title,
    touch: task.touch,
    issue: task.issue,
    pr: task.pr,
    branch: task.branch,
    leased: leaseAlive(task.lease, now),
    owner: implementerOf(task),
    score: task.review?.score ?? null,
    verdict: task.review?.verdict ?? null,
  }));
  if (args.flags.has("json")) {
    printJson({ config: state.config, tasks: view });
    return;
  }
  print("base=" + state.config.base + " autonomy=" + state.config.autonomy + " threshold=" + String(state.config.reviewThreshold));
  for (const item of view) {
    const review = item.verdict === null || item.score === null ? "" : " review=" + item.verdict + " " + item.score.toFixed(2);
    print("  " + item.id + " [" + item.status + "] " + item.title + (item.leased ? " lease=" + String(item.owner) : "") + review);
  }
  if (view.length === 0) print("  no tasks");
}

/**
 * Prints the single command that advances the most complete open task.
 *
 * The Stop hook and the SessionStart briefing use the same pure rule, so this
 * command is the one place a model or a person can ask "what now" and get the
 * same answer the loop would act on.
 */
async function next(args: Args): Promise<void> {
  const project = projectRoot(args);
  const state = await requireState(project);
  const id = args.positionals[0];
  const tasks = id === undefined ? state.tasks : [findTask(state, id)];
  const action = nextDeliveryAction(tasks, state.config.requiredCleanReviews ?? 1);
  if (args.flags.has("json")) {
    printJson({ next: action });
    return;
  }
  if (action === null) {
    print("No open task; every recorded task is merged or abandoned.");
    return;
  }
  print(action.taskId + " [" + action.status + "] " + action.title);
  print("  next: " + action.command);
  print("  why:  " + action.detail);
  if (action.issue !== null) print("  issue: #" + String(action.issue) + " (the pull request must close it)");
}

function readReviewInput(raw: unknown): ReviewInput {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error("review input must be a JSON object");
  }
  return raw as ReviewInput;
}

const REVIEWER_ID = /^[A-Za-z0-9._:-]{1,64}$/;

/** A P2 that blocks the round; injected when self-review is selected. */
function selfReviewFinding(id: string): Finding {
  return {
    severity: "P2",
    file: "review",
    line: 1,
    dimension: "correctness",
    summary: "Self-review is not accepted as a gate",
    evidence: "review engine 'self' was selected for " + id + "; self-review over-scores and hides defects",
    fix: "Run an EGM review: 'azflow review-open " + id + "', spawn Goldfish reviewers in fresh contexts, then score with engine 'egm'",
  };
}

/** A P2 that blocks the round; injected when no valid EGM review is attested. */
function unattestedFinding(id: string, missing: readonly string[] | null): Finding {
  return {
    severity: "P2",
    file: "review",
    line: 1,
    dimension: "correctness",
    summary: "Independent (EGM) review not attested",
    evidence: missing !== null
      ? "missing completed fresh-context attestation with instruction and changed-file evidence: " + missing.join(", ")
      : "no open review window for " + id + " at this head",
    fix: "Open a window with 'azflow review-open " + id + "', spawn Goldfish reviewers in fresh contexts, and attest each in the review input",
  };
}

/** Reads the current review window, or null when none is open or it is malformed. */
async function readReviewWindow(project: string): Promise<ReviewWindow | null> {
  const text = await readFile(reviewWindowPath(project), "utf8").catch(() => null);
  if (text === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  if (
    typeof parsed.taskId !== "string" ||
    typeof parsed.headSha !== "string" ||
    typeof parsed.reviewer !== "string" ||
    (parsed.engine !== "egm" && parsed.engine !== "self") ||
    typeof parsed.openedAt !== "string" ||
    typeof parsed.expiresAt !== "string" ||
    typeof parsed.maxAgents !== "number" ||
    !Array.isArray(parsed.reviewers) ||
    parsed.reviewers.length === 0 ||
    parsed.reviewers.some((reviewer) =>
      !isRecord(reviewer) ||
      typeof reviewer.id !== "string" ||
      typeof reviewer.instructionFile !== "string" ||
      typeof reviewer.focus !== "string" ||
      typeof reviewer.persona !== "string" ||
      !EGM_PERSONAS.includes(reviewer.persona as (typeof EGM_PERSONAS)[number]))
  ) {
    return null;
  }
  return parsed as unknown as ReviewWindow;
}

/**
 * Opens a short-lived review window for a task's current head. The delivery
 * guard permits sub-agent spawns only while a window is open, so an EGM review
 * can run in fresh contexts without leaving a permanent escape hatch behind.
 */
async function reviewOpen(args: Args): Promise<void> {
  const project = projectRoot(args);
  const id = args.positionals[0];
  if (id === undefined) throw new Error("review-open requires a task id");
  const reviewer = lastValue(args, "reviewer") ?? "egm-goldfish";
  if (!REVIEWER_ID.test(reviewer)) {
    throw new Error("reviewer id must be 1-64 ASCII letters, digits, or . _ : -");
  }
  const ttl = Number(lastValue(args, "ttl") ?? 20);
  if (!Number.isFinite(ttl) || ttl <= 0 || ttl > 120) {
    throw new Error("--ttl must be between 1 and 120 minutes");
  }
  const maxAgents = Number(lastValue(args, "max-agents") ?? 3);
  if (!Number.isInteger(maxAgents) || maxAgents < 1 || maxAgents > 8) {
    throw new Error("--max-agents must be between 1 and 8");
  }
  const state = await requireState(project);
  const task = findTask(state, id);
  if (task.worktree === null) {
    throw new Error("review-open requires a claimed worktree; run 'azflow claim " + id + "' first");
  }
  if (task.status === "merged" || task.status === "merged-issue-open") {
    throw new Error("review-open cannot open a window after merge; run 'azflow cleanup " + id + "' instead");
  }
  const headSha = revParse(task.worktree, "HEAD");
  const reviewers = createEgmReviewPlan(diffFiles(task.worktree, state.config.base));
  if (maxAgents < reviewers.length) {
    throw new Error("--max-agents must be at least " + String(reviewers.length) + " for this diff's required EGM roles");
  }
  const at = new Date();
  if (reviewConverged(task.review, headSha, state.config.requiredCleanReviews ?? 1)) {
    throw new Error("Review already converged at this head; run 'azflow next " + id + "' to continue delivery.");
  }
  const window: ReviewWindow = {
    taskId: id,
    headSha,
    reviewer,
    engine: "egm",
    openedAt: at.toISOString(),
    expiresAt: new Date(at.getTime() + ttl * 60_000).toISOString(),
    maxAgents,
    reviewers,
  };
  await mkdir(flowRoot(project), { recursive: true });
  const target = reviewWindowPath(project);
  const temp = target + "." + process.pid + ".tmp";
  await writeFile(temp, JSON.stringify(window, null, 2) + "\n", "utf8");
  try {
    await withLock(project, async (fresh) => {
      const stored = findTask(fresh, id);
      if (stored.status === "merged" || stored.status === "merged-issue-open") {
        throw new Error("task merged while opening its review window; run 'azflow cleanup " + id + "' instead");
      }
      await rename(temp, target);
    });
  } finally {
    await rm(temp, { force: true });
  }
  if (args.flags.has("json")) {
    printJson({
      window,
      instruction:
        "Spawn each listed reviewer in its own fresh context (fork_context: false or fork_turns: none). " +
        "Read its instructionFile, review the cumulative diff, and attest every role using its exact id and persona. " +
        "Include the instructionFile and a repository-relative changed path in each filesRead list. " +
        "All listed roles are required; partial or reused contexts fail the review gate.",
    });
    return;
  }
  print("Review window open for " + id + " at head " + headSha + " until " + window.expiresAt + ".");
  print("Required independent EGM personas: " + reviewers.map((entry) => entry.id).join(", ") + ".");
  for (const entry of reviewers) print(entry.id + " (" + entry.persona + "): " + entry.instructionFile + " — " + entry.focus);
  print("Open each listed instructionFile in a separate fresh context; attest every completed role.");
}

async function review(args: Args): Promise<void> {
  const project = projectRoot(args);
  if (args.flags.has("no-post")) throw new Error("--no-post is not supported: every scored review must be public. A failed post preserves the record for review-post; local repair remains available.");
  const id = args.positionals[0];
  if (id === undefined) throw new Error("review requires a task id");
  const inputFile = lastValue(args, "input");
  if (inputFile === undefined) throw new Error("review requires --input <review.json>");
  const rawText = await readFile(path.resolve(project, inputFile), "utf8");
  const input = readReviewInput(JSON.parse(rawText) as unknown);
  const state = await requireState(project);
  const task = findTask(state, id);
  const pr = lastValue(args, "pr");
  if (pr !== undefined) task.pr = Number(pr);
  const requestedBase = lastValue(args, "base");
  if (requestedBase !== undefined) {
    throw new Error("review always covers the cumulative diff from the configured base " + state.config.base + "; omit --base");
  }
  const base = state.config.base;

  // A review must be grounded in a real worktree and the mechanical scanner.
  // Trusting a model-supplied file list, or letting the scan be skipped, would
  // let a review hide defects and claim coverage it never performed.
  if (task.worktree === null) {
    throw new Error("review requires a claimed worktree; run 'azflow claim " + id + "' first");
  }
  // A review only counts when a fresh context produces it. The reviewer is a
  // separate identity from the implementer, so a self-review cannot pass, and
  // the record names who scored it.
  const reviewer = lastValue(args, "reviewer");
  if (reviewer === undefined || reviewer.trim() === "") {
    throw new Error("review requires --reviewer <id> naming the fresh-context reviewer");
  }
  if (asciiIssues(reviewer).length > 0 || !/^[A-Za-z0-9._:-]{1,64}$/.test(reviewer)) {
    throw new Error("reviewer id must be 1-64 ASCII letters, digits, or . _ : -");
  }
  const implementer = implementerOf(task);
  if (implementer !== null && implementer === reviewer) {
    throw new Error(
      "reviewer " + reviewer + " is the implementer of " + id +
        "; this tool only enforces distinct identity, so the review must run in a separate agent with a fresh context",
    );
  }
  const diff: string[] = diffFiles(task.worktree, base);
  const reviewed: string[] = Array.isArray(input.reviewedFiles) ? input.reviewedFiles : [];
  const scanned = scanDiff(diffAddedLines(task.worktree, base), {
    frameworkAllowlist: state.config.allowFrameworks,
  });
  const findings: Finding[] = mergeFindings(
    Array.isArray(input.findings) ? input.findings : [],
    scanned,
  );
  // A review only counts for the commit it actually saw. Resolve the real head
  // and reject a record that names a different commit, so an older or invented
  // SHA cannot be scored and then shipped.
  const actualHead = revParse(task.worktree, "HEAD");
  if (input.headSha !== "" && input.headSha !== actualHead) {
    throw new Error(
      "review headSha " + input.headSha + " does not match the current head " + actualHead,
    );
  }
  // Rounds advance one at a time, and a later round must carry the prior round's
  // recorded score. This stops a re-rolled or skipped round from jumping the
  // score past what the resolved findings can justify.
  const prior = task.review;
  if (prior === null) {
    if (input.round !== 1) {
      throw new Error("the first review of " + id + " must be round 1");
    }
  } else {
    if (input.round !== prior.round + 1) {
      throw new Error(
        "review round must advance by one: last recorded round " + String(prior.round) +
          ", claimed " + String(input.round),
      );
    }
    if (input.previous === null || input.previous === undefined) {
      throw new Error(
        "round " + String(input.round) + " must include a previous record (score, resolved) from round " +
          String(prior.round),
      );
    }
    if (input.previous.score !== prior.score) {
      throw new Error(
        "previous.score " + String(input.previous.score) + " does not match recorded round " +
          String(prior.round) + " score " + String(prior.score),
      );
    }
  }
  const headSha = actualHead;
  if (reviewConverged(task.review, headSha, state.config.requiredCleanReviews ?? 1)) {
    throw new Error("Review already converged at this head; run 'azflow next " + id + "' to continue delivery.");
  }
  // Independent review is enforced here, not inside the scorer, so the
  // deterministic scorer stays free of policy. A self-review, or an EGM run that
  // any required fresh-context reviewer lacks evidence, injects a P2 that caps the round
  // at 4.50 and blocks the merge. A self-score cannot quietly pass itself.
  const engine = (lastValue(args, "engine") ?? state.config.reviewEngine) as string;
  if (engine !== "egm" && engine !== "self") {
    throw new Error("--engine must be 'egm' or 'self'");
  }
  const attestation = Array.isArray(input.reviewers) ? input.reviewers : [];
  const validAttestations = attestation.filter((entry): entry is Record<string, unknown> =>
    isRecord(entry) && typeof entry.id === "string" && typeof entry.persona === "string" &&
    typeof entry.status === "string" && typeof entry.freshContext === "boolean" &&
    Array.isArray(entry.filesRead) && entry.filesRead.every((file) => typeof file === "string"));
  const reviewers = validAttestations.map((entry) => ({
    id: entry.id as string,
    persona: entry.persona as string,
    status: entry.status as string,
    freshContext: entry.freshContext as boolean,
    filesRead: entry.filesRead as string[],
  }));
  const window = await readReviewWindow(project);
  const windowOpen =
    window !== null &&
    window.taskId === id &&
    window.engine === "egm" &&
    window.headSha === headSha &&
    Date.parse(window.expiresAt) > Date.now();
  if (engine === "self") {
    findings.push(selfReviewFinding(id));
  } else {
    const missing = windowOpen ? missingEgmReviewers(window.reviewers, diff, reviewers) : null;
    if (missing === null || missing.length > 0) findings.push(unattestedFinding(id, missing));
  }
  const scoredInput: ReviewInput = {
    ...input,
    diffFiles: diff,
    reviewedFiles: reviewed,
    findings,
    headSha,
  };
  const result = scoreReview(scoredInput, { ...DEFAULT_POLICY, threshold: state.config.reviewThreshold });
  const at = nowIso();
  const directory = reviewsRoot(project);
  await mkdir(directory, { recursive: true });
  const record: ReviewRecord = {
    headSha: scoredInput.headSha,
    round: scoredInput.round,
    score: result.score,
    verdict: result.verdict,
    reviewer,
    at,
    engine: engine === "self" ? "self" : "egm",
    cleanStreak: engine === "egm" ? cleanReviewStreak(prior, headSha, result) : 0,
  };
  const meta = {
    taskId: task.id,
    issue: task.issue,
    previousHeadSha: task.review === null ? null : task.review.headSha,
    reviewedAt: at,
    findings,
    headSha: scoredInput.headSha,
    carryOver: scoredInput.carryOver,
    resolved: scoredInput.previous === null || scoredInput.previous === undefined ? [] : scoredInput.previous.resolved,
    dimensions: scoredInput.dimensions,
    reviewer,
    engine: engine === "self" ? ("self" as const) : ("egm" as const),
    cleanStreak: record.cleanStreak,
    requiredCleanReviews: state.config.requiredCleanReviews ?? 1,
  };
  const report = renderReport(result, meta);
  await writeFile(
    path.join(directory, task.id + "-r" + String(scoredInput.round) + ".json"),
    JSON.stringify({ input: scoredInput, result }, null, 2) + "\n",
    "utf8",
  );
  await writeFile(path.join(directory, task.id + "-r" + String(scoredInput.round) + ".md"), report + "\n", "utf8");
  await withLock(project, async (fresh) => {
    const stored = findTask(fresh, task.id);
    if (task.pr !== null) stored.pr = task.pr;
    stored.review = record;
    stored.unpublishedReviewRounds = [...new Set([...(stored.unpublishedReviewRounds ?? []), record.round])];
    stored.stageReviews[record.headSha] = {
      headSha: record.headSha,
      round: record.round,
      score: record.score,
      verdict: record.verdict,
      reviewer,
      at: record.at,
    };
    if (stored.status !== "merged") stored.status = "review";
    touch(stored);
  });
  // The window authorised exactly this head; once scored, a later round must
  // open its own window at the new head instead of reusing this one.
  await rm(reviewWindowPath(project), { force: true }).catch(() => undefined);
  const postPr = task.pr;
  const postTarget = postPr ?? task.issue;
  let posted = false;
  let commentError: string | null = null;
  if (postTarget !== null) {
    commentError = await publishReviewReport(project, postTarget, report, {
      round: record.round,
      headSha: record.headSha,
      taskId: id,
      verdict: record.verdict,
      score: record.score,
    }, postPr === null ? "issue" : "pr");
    posted = commentError === null;
  } else {
    commentError = "Review score must be public: link an issue or PR, then retry review-post. Local repair remains available.";
  }
  if (posted) {
    await withLock(project, async (fresh) => {
      const stored = findTask(fresh, id);
      stored.unpublishedReviewRounds = (stored.unpublishedReviewRounds ?? []).filter((round) => round !== record.round);
    });
  }
  if (args.flags.has("json")) {
    printJson({ result, record, report, posted, commentError });
  } else {
    print(report);
  }
  if (result.verdict !== "PASS") process.exitCode = 2;
  else if (commentError !== null) process.exitCode = 1;
  if (commentError !== null) {
    process.stderr.write(
      commentError + "\nretry: azflow review-post " + id + " --round " + String(record.round) + "\n",
    );
  }
}

/**
 * Re-posts a recorded review report after a temporary post failure. The file
 * and ledger are checked again, so a hand-written or altered body can never
 * bypass the fixed template.
 */
async function reviewPost(args: Args): Promise<void> {
  const project = projectRoot(args);
  const id = args.positionals[0];
  if (id === undefined) throw new Error("review-post requires a task id");
  const state = await requireState(project);
  const task = findTask(state, id);
  const prValue = lastValue(args, "pr");
  const pr = prValue === undefined ? task.pr : Number(prValue);
  const roundValue = lastValue(args, "round");
  const round = roundValue === undefined
    ? task.review?.round ?? null
    : Number(roundValue);
  if (!Number.isInteger(round) || round === null || round <= 0) {
    throw new Error("review-post requires --round <n> or a recorded review round");
  }
  if ((pr === null && task.issue === null) || (pr !== null && (!Number.isInteger(pr) || pr <= 0))) {
    throw new Error("review-post requires a linked issue or pull request");
  }
  const directory = reviewsRoot(project);
  const reportPath = path.join(directory, id + "-r" + String(round) + ".md");
  const recordPath = path.join(directory, id + "-r" + String(round) + ".json");
  let report: string;
  let record: unknown;
  try {
    [report, record] = await Promise.all([readFile(reportPath, "utf8"), readFile(recordPath, "utf8")]);
  } catch (error) {
    throw prepFailure(
      "review report or record for round " + String(round) + " is missing: " +
        (error instanceof Error ? error.message : String(error)) + "\n",
      2,
    );
  }
  let parsedRecord: {
    input?: { headSha?: unknown };
    result?: { round?: unknown; score?: unknown; verdict?: unknown };
  };
  try {
    parsedRecord = JSON.parse(record as string) as typeof parsedRecord;
  } catch (error) {
    throw prepFailure(
      "review record for round " + String(round) + " is not valid JSON: " +
        (error instanceof Error ? error.message : String(error)) + "\n",
      2,
    );
  }
  const headSha = typeof parsedRecord.input?.headSha === "string" ? parsedRecord.input.headSha : "";
  const recordRound = typeof parsedRecord.result?.round === "number" ? parsedRecord.result.round : null;
  const score = typeof parsedRecord.result?.score === "number" ? parsedRecord.result.score : null;
  const verdict = parsedRecord.result?.verdict === "PASS" || parsedRecord.result?.verdict === "FAIL"
    ? parsedRecord.result.verdict
    : null;
  if (headSha === "" || recordRound !== round || score === null || verdict === null) {
    throw prepFailure(
      "review record for round " + String(round) + " is incomplete or does not match the requested round\n",
      2,
    );
  }
  const problems = validateReviewComment(report, {
    round,
    headSha,
    taskId: id,
    verdict,
    score,
  });
  if (problems.length > 0) {
    throw prepFailure("review report does not match the required template: " + problems.join("; ") + "\n", 2);
  }
  const commentError = await publishReviewReport(project, pr ?? task.issue ?? 0, report, {
    round,
    headSha,
    taskId: id,
    verdict,
    score,
  }, pr === null ? "issue" : "pr");
  if (commentError !== null) {
    process.stderr.write(commentError + "\nretry: azflow review-post " + id + " --round " + String(round) + "\n");
    process.exitCode = 1;
    return;
  }
  await withLock(project, async (fresh) => {
    const stored = findTask(fresh, id);
    stored.unpublishedReviewRounds = (stored.unpublishedReviewRounds ?? []).filter((pending) => pending !== round);
  });
  printJson({ task: id, pr, round, headSha, verdict, score, posted: true });
}

interface GateRow {
  readonly gate: string;
  readonly pass: boolean;
  readonly detail: string;
}

const BLOCKING_LABELS = ["do-not-merge", "blocked", "wip", "needs-decision"];

async function ship(args: Args): Promise<void> {
  const project = projectRoot(args);
  const state = await requireState(project);
  const explicitPr = lastValue(args, "pr");
  const id = args.positionals[0];
  const task = explicitPr !== undefined
    ? findTaskByPr(state, Number(explicitPr)) ?? (id === undefined ? null : findTask(state, id))
    : id === undefined
      ? null
      : findTask(state, id);
  if (task === null) throw new Error("ship requires a task id or --pr");
  let prNumber = task.pr ?? (explicitPr === undefined ? null : Number(explicitPr));
  if (prNumber === null) {
    // Every gate runs against a real pull request view, and `gh pr create` is
    // refused inside the project, so ship opens the missing pull request itself
    // instead of stalling the last step of a verified branch.
    if (args.flags.has("dry-run")) {
      throw new Error(
        task.id + " has no pull request yet; a live ship opens one automatically, " +
          "but the gates need the real pull request, so re-run without --dry-run",
      );
    }
    let created: CreatedPullRequest;
    try {
      created = await createPullRequest(project, state, task, args, false);
    } catch (error) {
      const exitCode = (error as { exitCode?: unknown }).exitCode;
      if (typeof exitCode !== "number") throw error;
      process.stderr.write((error instanceof Error ? error.message : String(error)) + "\n");
      process.exitCode = exitCode;
      return;
    }
    prNumber = created.number;
    // stderr keeps `ship --json` parseable while still announcing the open.
    process.stderr.write("opened pull request #" + String(created.number) + " for " + task.id + "\n");
  }
  // An explicit PR still routes through the same gate, so its linked issue is
  // resolved from the ledger (or created/supplied) before the body is checked.
  if (args.flags.has("verify-issue")) {
    const passed = await finishIssueAcceptance(project, task, prNumber, args.flags.has("dry-run"), lastValue(args, "acceptance-evidence"));
    if (!passed && !args.flags.has("dry-run")) process.exitCode = 2;
    if (passed && !args.flags.has("dry-run")) {
      const warnings = await cleanupDelivery(project, task.id, args.flags.has("keep-branch"));
      for (const warning of warnings) process.stderr.write(warning + "\n");
      if (warnings.length > 0) process.exitCode = 1;
    }
    return;
  }
  const remotePr = prView(project, prNumber);
  if (remotePr.state === "MERGED" && task.status !== "merged") {
    if (!args.flags.has("dry-run")) {
      await withLock(project, async (fresh) => {
        const stored = findTask(fresh, task.id);
        stored.status = "merged-issue-open";
        stored.pr = prNumber;
        stored.cleanupPending = true;
        touch(stored);
      });
    }
    print("PR is already merged. Sync the base and run azflow ship " + task.id + " --verify-issue; local repair remains available.");
    return;
  }
  if (task.status === "merged") {
    if (args.flags.has("dry-run")) return;
    const warnings = await cleanupDelivery(project, task.id, args.flags.has("keep-branch"));
    for (const warning of warnings) process.stderr.write(warning + "\n");
    if (warnings.length > 0) process.exitCode = 1;
    return;
  }
  // The issue is what the pull request must close, so an orphaned pull request
  // gets one before it is judged. Supplying --issue avoids creating a duplicate
  // when the work belongs to a tracker issue the ledger lost.
  const linkedIssue = await ensureIssue(project, task.id, args);
  if (linkedIssue !== null && linkedIssue !== task.issue) {
    await withLock(project, async (fresh) => {
      const stored = findTask(fresh, task.id);
      stored.issue = linkedIssue;
      touch(stored);
    });
    task.issue = linkedIssue;
  }
  let issueLink = { linked: task.issue !== null, detail: task.issue === null ? "no linked issue" : "" };
  try {
    issueLink = await syncIssueLink(project, state, task, prNumber, args.flags.has("dry-run"));
  } catch (error) {
    process.stderr.write((error instanceof Error ? error.message : String(error)) + "\n");
    process.exitCode = 1;
    return;
  }
  const pr = prView(project, prNumber);
  checkPullRequest(pr);
  checkBranch(project, state.config.base, pr.headRefOid);
  const checks = prChecks(project, prNumber);
  const gates: GateRow[] = [];
  const review = task.review;
  gates.push({
    gate: "review-convergence",
    pass: reviewConverged(review, pr.headRefOid, state.config.requiredCleanReviews ?? 1),
    detail: String(review?.cleanStreak ?? 0) + " of " + String(state.config.requiredCleanReviews ?? 1) + " consecutive clean reviews at PR head",
  });
  gates.push({
    gate: "review-pass",
    pass: review !== null && review.verdict === "PASS",
    detail: review === null ? "no review record" : review.verdict + " at " + review.score.toFixed(2),
  });
  const closesIssue =
    task.issue !== null &&
    (args.flags.has("dry-run") ? issueLink.linked : new RegExp("Refs #" + String(task.issue) + "(?![0-9])").test(pr.body));
  gates.push({
    gate: "issue-linked",
    pass: closesIssue,
    detail:
      task.issue === null
        ? "no linked issue"
        : issueLink.detail,
  });
  const stageHead = pr.headRefOid !== "" ? pr.headRefOid : task.branch ?? "";
  const stageCommits = stageHead === "" ? [] : branchCommits(project, state.config.base, stageHead)
    .map((commit) => revParse(project, commit.sha));
  const headStage = pr.headRefOid === "" ? null : task.stageReviews[pr.headRefOid] ?? null;
  gates.push({
    gate: "stage-reviews",
    pass:
      stageCommits.length > 0 && headStage !== null &&
      headStage.verdict === "PASS" && headStage.score > state.config.reviewThreshold,
    detail:
      stageCommits.length === 0
        ? "no branch commits resolved"
        : headStage === null
            ? "head has no stage record"
            : String(stageCommits.length) + " commits covered by head review, " + headStage.verdict + " " + headStage.score.toFixed(2),
  });
  const implementer = implementerOf(task);
  gates.push({
    gate: "reviewer-independent",
    pass:
      review !== null && review.reviewer !== undefined && review.reviewer !== "" &&
      review.reviewer !== implementer,
    detail:
      review === null
        ? "no review record"
        : review.reviewer === undefined
          ? "review names no reviewer"
          : "reviewer " + review.reviewer + " vs implementer " + String(implementer ?? "unknown"),
  });
  gates.push({
    gate: "review-score",
    pass: review !== null && review.score > state.config.reviewThreshold,
    detail: review === null ? "no score" : String(review.score.toFixed(2)) + " > " + state.config.reviewThreshold.toFixed(2),
  });
  gates.push({
    gate: "review-head",
    pass: review !== null && review.headSha === pr.headRefOid,
    detail: review === null ? "no reviewed head" : review.headSha + " vs " + pr.headRefOid,
  });
  // The review result must also be visible on the pull request itself, as the
  // fixed report template. A local file is not proof the reviewers' verdict was
  // ever published, so the gate reads the real comment list and repairs a post
  // that a transient failure dropped instead of merging silently.
  if (review === null) {
    gates.push({ gate: "review-comment", pass: false, detail: "no review record" });
  } else {
    const expect: ReviewCommentExpectation = {
      round: review.round,
      headSha: review.headSha,
      taskId: task.id,
      verdict: review.verdict,
      score: review.score,
    };
    const hasReport = (): boolean =>
      prComments(project, prNumber).some((comment) => publicationViolation(comment.body) === null && validateReviewComment(comment.body, expect).length === 0);
    let present = hasReport();
    let detail = present ? "templated review comment present" : "no templated review comment";
    if (!present && !args.flags.has("dry-run")) {
      const reportPath = path.join(reviewsRoot(project), task.id + "-r" + String(review.round) + ".md");
      const report = await readFile(reportPath, "utf8").catch(() => null);
      if (report === null) {
        detail = "review report is missing: " + reportPath;
        process.stderr.write(detail + "\n");
      } else {
        const commentError = await publishReviewReport(project, prNumber, report, expect);
        if (commentError !== null) {
          detail = commentError;
          process.stderr.write("review comment repair failed: " + commentError + "\n");
        } else {
          present = hasReport();
          detail = present ? "templated review comment repaired" : "posted the report, but it is not on the pull request";
        }
      }
    } else if (!present) {
      detail = "a live ship posts the templated report before merging";
    }
    gates.push({ gate: "review-comment", pass: present, detail });
  }
  gates.push({
    gate: "ci-green",
    pass: checks.ok,
    detail: checks.ok ? String(checks.total) + " checks green" : "failing=" + checks.failing.join(",") + " pending=" + checks.pending.join(","),
  });
  gates.push({
    gate: "mergeable",
    pass: pr.mergeable === "MERGEABLE" && pr.mergeStateStatus !== "DIRTY",
    detail: pr.mergeable + " / " + pr.mergeStateStatus,
  });
  gates.push({
    gate: "base-unchanged",
    pass: pr.baseRefName === state.config.base,
    detail: pr.baseRefName + " vs " + state.config.base,
  });
  const blocking = pr.labels.filter((label) => BLOCKING_LABELS.includes(label));
  gates.push({
    gate: "no-blocking-label",
    pass: blocking.length === 0,
    detail: blocking.length === 0 ? "none" : blocking.join(", "),
  });
  gates.push({
    gate: "not-draft",
    pass: !pr.isDraft,
    detail: pr.isDraft ? "draft" : "ready",
  });
  gates.push({
    gate: "pr-open",
    pass: pr.state === "OPEN",
    detail: pr.state,
  });
  gates.push({
    gate: "autonomy",
    pass: state.config.autonomy === "full",
    detail: state.config.autonomy,
  });
  gates.push({ gate: "acceptance-plan", pass: isAcceptancePlan(task.acceptancePlan), detail: "Original criteria and explicit version/tag decisions must be recorded before merging." });
  gates.push({ gate: "review-publication", pass: (task.unpublishedReviewRounds ?? []).length === 0, detail: "Every scored round must be published; retry azflow review-post for pending rounds." });
  const content = gates.every((gate) => gate.pass) && task.issue !== null
    ? await pullRequestContent(project, state, task, branchCommits(project, state.config.base, pr.headRefOid), task.issue)
    : null;
  if (content !== null) {
    requirePublic(content.body);
    const problems = validatePullRequestBody(content.body, { issueId: task.issue }).violations;
    gates.push({ gate: "final-body", pass: problems.length === 0, detail: problems.length === 0 ? "Refreshed body cannot auto-close issues" : problems.join("; ") });
  }
  const failed = gates.filter((gate) => !gate.pass);
  const outcome = { task: task.id, pr: prNumber, headSha: pr.headRefOid, gates, failed: failed.map((gate) => gate.gate), merged: false };
  if (args.flags.has("json")) printJson(outcome);
  else {
    print("Ship gates for " + task.id + " / PR #" + String(prNumber) + " @ " + pr.headRefOid);
    for (const gate of gates) print("  " + (gate.pass ? "PASS" : "FAIL") + " " + gate.gate + ": " + gate.detail);
  }
  // A dry run is still a preflight: failed gates must exit non-zero so CI can
  // gate on the report instead of reading a clean exit as a clean pull request.
  if (failed.length > 0) {
    process.exitCode = 2;
    return;
  }
  if (args.flags.has("dry-run")) return;
  // Refresh the body from the review record and the real commit list, so the
  // merged pull request carries the audit trail the gates just accepted.
  if (content === null) throw new Error("Cannot refresh an unlinked pull request.");
  prEdit(project, prNumber, { body: content.body });
  if (!args.flags.has("json")) {
    print("Squash-merging PR #" + String(prNumber));
  }
  prMerge(project, prNumber, "squash", pr.headRefOid, task.issue);
  const issueClosed = false;
  await withLock(project, async (fresh) => {
    const stored = findTask(fresh, task.id);
    stored.status = "merged-issue-open";
    stored.pr = prNumber;
    stored.cleanupPending = true;
    touch(stored);
  });
  process.stderr.write("Issue remains open pending acceptance: azflow ship " + task.id + " --verify-issue\n");
  const fetched = git(["fetch", state.config.remote, "--prune"], { cwd: project });
  let synced = false;
  if (fetched.status === 0) {
    const co = git(["checkout", state.config.base], { cwd: project });
    if (co.status === 0) {
      const pull = git(["pull", "--ff-only", state.config.remote, state.config.base], { cwd: project });
      synced = pull.status === 0;
    }
  }
  const cleanupWarnings = await cleanupDelivery(project, task.id, args.flags.has("keep-branch"));
  for (const warning of cleanupWarnings) process.stderr.write("Cleanup pending: " + warning + "\n");
  if (cleanupWarnings.length > 0) process.exitCode = 1;
  if (args.flags.has("json")) printJson({ ...outcome, merged: true, synced, issueClosed });
  else {
    if (synced) {
      print("Merged and synced " + state.config.base);
    } else {
      print("Merged PR #" + String(prNumber) + " but could not fast-forward local " + state.config.base + "; run git pull manually.");
      process.exitCode = 1;
    }
  }
}

async function recover(args: Args): Promise<void> {
  const project = projectRoot(args);
  const state = await requireState(project);
  const now = Date.now();
  const reclaimed: string[] = [];
  const revive = await withLock(project, async (state) => {
    for (const task of state.tasks) {
      if (task.status !== "active") continue;
      if (leaseAlive(task.lease, now)) continue;
      task.lease = null;
      task.status = "planned";
      touch(task);
      reclaimed.push(task.id);
    }
    return reclaimed;
  });
  const directory = worktreesRoot(project);
  let orphans: string[] = [];
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    const owned = new Set(state.tasks.map((task) => (task.worktree === null ? "" : path.basename(task.worktree))));
    orphans = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).filter((name) => !owned.has(name));
  } catch {
    orphans = [];
  }
  if (args.flags.has("force")) {
    for (const name of orphans) {
      worktreeRemove(project, path.join(directory, name));
    }
  }
  printJson({ reclaimed: revive, orphanWorktrees: orphans, removed: args.flags.has("force") });
}

async function doctor(args: Args): Promise<void> {
  const project = projectRoot(args);
  const checks: GateRow[] = [];
  checks.push({ gate: "node", pass: Number(process.versions.node.split(".")[0]) >= 22, detail: process.versions.node });
  const repo = git(["rev-parse", "--show-toplevel"], { cwd: project });
  checks.push({ gate: "git", pass: repo.status === 0, detail: repo.status === 0 ? repo.stdout.trim() : repo.stderr.trim() });
  const gh = ghAvailable(project);
  checks.push({ gate: "gh-auth", pass: gh, detail: gh ? "authenticated" : "run gh auth login" });
  const state = await readState(project);
  checks.push({ gate: "state", pass: state !== null, detail: state === null ? "run azflow init" : String(state.tasks.length) + " tasks" });
  if (state !== null) {
    const branch = currentBranch(project);
    checks.push({
      gate: "base-branch",
      pass: branch !== state.config.base,
      detail: branch === state.config.base ? "on base branch " + branch : branch,
    });
    const orphan = state.tasks.find(
      (task) => task.branch !== null && task.status !== "merged" && task.issue === null,
    );
    checks.push({
      gate: "issue-link",
      pass: orphan === undefined,
      detail:
        orphan === undefined
          ? state.tasks.filter((task) => task.branch !== null).length + " active branches carry issues"
          : orphan.id + " has a branch but no issue; run 'azflow claim " + orphan.id + " --issue <n>'",
    });
    const engine = state.config.reviewEngine;
    checks.push({
      gate: "review-engine",
      pass: engine === "egm",
      detail:
        engine === "egm"
          ? "localized EGM Goldfish review roles are bundled with Delivery Loop"
          : "self review is not accepted; set reviewEngine to egm",
    });
  }
  // Continuity sits outside the ledger block so a project that lost its ledger
  // but left a goal or a worktree behind is still reported.
  const goal = await readGoal(project).catch(() => null);
  const worktreeNames = await readdir(worktreesRoot(project), { withFileTypes: true })
    .then((entries) => entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name))
    .catch(() => [] as string[]);
  const findings = detectDrift(
    { goalStatus: goal?.status ?? null, tasks: state?.tasks ?? [], worktreeDirectories: worktreeNames },
    Date.now(),
  );
  const firstFix = findings.at(0)?.fix ?? "";
  checks.push({
    gate: "continuity",
    pass: findings.length === 0,
    detail: findings.length === 0 ? driftSummary(findings) : driftSummary(findings) + "; " + firstFix,
  });
  const failed = checks.filter((check) => !check.pass);
  if (args.flags.has("json")) printJson({ checks, failed: failed.map((check) => check.gate) });
  else {
    for (const check of checks) print((check.pass ? "PASS " : "FAIL ") + check.gate + ": " + check.detail);
  }
  if (failed.length > 0) process.exitCode = 2;
}

function parseConfigValue(key: string, raw: string): Record<string, unknown> {
  if (key === "checks" || key === "allowFrameworks") {
    return { [key]: raw.split(",").map((item) => item.trim()).filter((item) => item !== "") };
  }
  if (key === "maxParallel" || key === "leaseTtlMinutes" || key === "reviewThreshold" || key === "requiredCleanReviews") {
    const value = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(value)) throw new Error("config " + key + " expects a number.");
    return { [key]: value };
  }
  return { [key]: raw.trim() };
}

async function configCommand(args: Args): Promise<void> {
  const project = projectRoot(args);
  const sub = args.positionals[0] ?? "show";
  if (sub === "keys") {
    print(CONFIG_KEYS.join("\n"));
    return;
  }
  if (sub === "show") {
    const state = await requireState(project);
    if (args.flags.has("json")) printJson(state.config);
    else {
      for (const [key, value] of Object.entries(state.config)) {
        print(key + ": " + (Array.isArray(value) ? value.join(", ") || "(none)" : String(value)));
      }
    }
    return;
  }
  if (sub === "set") {
    const key = args.positionals[1];
    if (key === undefined) throw new Error("Usage: azflow config set <key> <value>");
    const patch = parseConfigValue(key, args.positionals.slice(2).join(" "));
    const next = await withLock(project, async (state) => {
      state.config = applyConfigPatch(state.config, patch);
      return state.config;
    });
    print("Config " + key + " updated.");
    if (args.flags.has("json")) printJson(next);
    return;
  }
  throw new Error("Unknown config subcommand: " + sub);
}

function goalUsage(): void {
  print(
    [
      "azflow goal - long-horizon goal run that survives without Goal mode",
      "",
      "Usage:",
      "  azflow goal start \"<objective>\" --done-when \"<criterion>\" [--done-when \"<criterion>\"] [--max-iterations N] [--max-no-progress N] [--next-step \"<text>\"] [--allow \"<pattern>\"] [--auto-budget] [--replace]",
      "  azflow goal status [--json]",
      "  azflow goal next",
      "  azflow goal note \"<what changed>\" [--evidence \"<output or sha>\"] [--next-step \"<text>\"]",
      "  azflow goal next-step \"<text>\"",
      "  azflow goal pause [--reason \"<why>\"]",
      "  azflow goal resume",
      "  azflow goal extend --by <N>",
      "  azflow goal complete [--summary \"<result>\"] [--force]",
      "  azflow goal reopen",
      "  azflow goal abandon [--reason \"<why>\"]",
      "",
      "Goal file: .azflow/goal.json (local, git-ignored). The Stop hook keeps the turn",
      "alive while the goal is active and work remains, re-injecting the compass each pass.",
    ].join("\n"),
  );
}

async function goalCommand(args: Args): Promise<void> {
  const sub = args.positionals[0] ?? "status";
  const cwd = projectRoot(args);
  const project = lastValue(args, "project") === undefined ? await findGoalProject(cwd) ?? cwd : cwd;
  const rest = args.positionals.slice(1);
  const text = rest.join(" ").trim();
  const at = nowIso();

  const positiveInt = (name: string, fallback: number): number => {
    const raw = lastValue(args, name);
    if (raw === undefined) return fallback;
    const value = Number(raw);
    if (!Number.isInteger(value) || value <= 0) throw new Error("--" + name + " must be a positive integer.");
    return value;
  };

  const requireGoal = async (): Promise<GoalState> => {
    const goal = await readGoal(project);
    if (goal === null) throw new Error("No goal at " + flowRoot(project) + ". Start one with `azflow goal start`.");
    return goal;
  };

  switch (sub) {
    case "start": {
      const objective = (lastValue(args, "objective") ?? text).trim();
      const goal = await createGoal(
        project,
        {
          objective,
          doneWhen: allValues(args, "done-when"),
          maxIterations: args.flags.has("auto-budget")
            ? undefined
            : positiveInt("max-iterations", DEFAULT_MAX_ITERATIONS),
          maxNoProgress: positiveInt("max-no-progress", DEFAULT_MAX_NO_PROGRESS),
          nextStep: lastValue(args, "next-step"),
          allowedCommands: allValues(args, "allow"),
        },
        { replace: args.flags.has("replace") },
      );
      print("Goal started at " + goalPath(project));
      print(goalCompass(goal, await readState(project).catch(() => null)));
      return;
    }
    case "status": {
      const goal = await readGoal(project);
      const flow = await readState(project).catch(() => null);
      if (goal === null) {
        if (args.flags.has("json")) printJson({ goal: null });
        else print("No goal at " + flowRoot(project) + ". Start one with `azflow goal start \"<objective>\" --done-when \"<criterion>\"`.");
        return;
      }
      if (args.flags.has("json")) {
        printJson({ goal, nextStep: nextStepFor(goal, flow) });
        return;
      }
      print(goalCompass(goal, flow));
      return;
    }
    case "next": {
      const goal = await requireGoal();
      print(nextStepFor(goal, await readState(project).catch(() => null)));
      return;
    }
    case "note": {
      if (text === "") throw new Error("azflow goal note needs a note describing what changed.");
      const evidence = (lastValue(args, "evidence") ?? "").trim();
      const nextStep = lastValue(args, "next-step");
      const updated = await updateGoal(project, (goal) => {
        const entry = { at, iteration: goal.iteration, note: text.slice(0, 4000), evidence: evidence.slice(0, 4000) };
        return {
          ...goal,
          progress: [...goal.progress.slice(-(MAX_PROGRESS_ENTRIES - 1)), entry],
          nextStep: nextStep === undefined ? goal.nextStep : nextStep.trim().slice(0, 4000),
          updatedAt: at,
        };
      });
      if (updated === null) throw new Error("No goal at " + flowRoot(project) + ".");
      print("Recorded progress on goal (pass " + updated.iteration + ", status " + updated.status + ").");
      return;
    }
    case "next-step": {
      const updated = await updateGoal(project, (goal) => ({ ...goal, nextStep: text.slice(0, 4000), updatedAt: at }));
      if (updated === null) throw new Error("No goal at " + flowRoot(project) + ".");
      print(text === "" ? "Next step cleared." : "Next step: " + text);
      return;
    }
    case "pause": {
      const reason = (lastValue(args, "reason") ?? text).trim();
      const updated = await updateGoal(project, (goal) => {
        if (goal.status === "complete" || goal.status === "abandoned") throw new Error("Cannot pause a " + goal.status + " goal.");
        return {
          ...goal,
          status: "paused",
          blockers: reason === "" ? goal.blockers : pushBlocker(goal.blockers, "Paused: " + reason),
          updatedAt: at,
        };
      });
      if (updated === null) throw new Error("No goal at " + flowRoot(project) + ".");
      print("Goal paused." + (reason === "" ? "" : " " + reason));
      return;
    }
    case "resume": {
      const marker = await progressMarker(project);
      const updated = await updateGoal(project, (goal) => {
        if (goal.status !== "paused" && goal.status !== "stalled") throw new Error("Only a paused or stalled goal can be resumed.");
        if (goal.iteration >= goal.maxIterations) throw new Error("Extend the exhausted goal budget before resuming.");
        return { ...goal, status: "active", noProgress: 0, recoveryPasses: 0, retry: null, diagnosed: false, lastMarker: marker, updatedAt: at };
      });
      if (updated === null) throw new Error("No goal at " + flowRoot(project) + ".");
      print("Goal resumed (pass " + updated.iteration + " of " + updated.maxIterations + ").");
      return;
    }
    case "verify": {
      const goal = await requireGoal();
      const report = await verifyDoneWhen(project, goal.doneWhen);
      if (args.flags.has("json")) {
        printJson(report);
        return;
      }
      print(describeDoneWhen(report));
      print("Verifiable: " + (report.allVerifiable ? "yes" : "no"));
      print("Satisfied: " + (report.allPassed ? "yes" : "no"));
      return;
    }
    case "extend": {
      const rawBy = lastValue(args, "by");
      if (rawBy === undefined) throw new Error("azflow goal extend needs --by <N>.");
      const by = Number(rawBy);
      if (!Number.isInteger(by) || by <= 0) throw new Error("--by must be a positive integer.");
      const updated = await updateGoal(project, (goal) => ({ ...goal, maxIterations: goal.maxIterations + by, updatedAt: at }));
      if (updated === null) throw new Error("No goal at " + flowRoot(project) + ".");
      print("Iteration budget extended by " + by + " to " + updated.maxIterations + ".");
      return;
    }
    case "complete": {
      const summary = (lastValue(args, "summary") ?? text).trim();
      const flow = await readState(project).catch(() => null);
      const open = flow === null ? [] : openTasks({ goalStatus: "complete", tasks: flow.tasks });
      const forced = args.flags.has("force");
      if (open.length > 0 && !forced) {
        throw new Error(
          "Refusing to complete: the ledger still holds open work (" +
            open.map((task) => task.id + " " + task.status).join(", ") +
            "). Finish it, or run `azflow goal complete --force --summary \"<why>\"` to close anyway.",
        );
      }
      const updated = await updateGoal(project, (goal) => ({
        ...goal,
        status: "complete",
        summary: summary === "" ? goal.summary : summary.slice(0, 4000),
        updatedAt: at,
      }));
      if (updated === null) throw new Error("No goal at " + flowRoot(project) + ".");
      if (open.length === 0) await removeTerminalGoal(project);
      print(
        "Goal complete." +
          (summary === "" ? "" : " " + summary) +
          (open.length > 0
            ? " Forced with " + open.length + " open task(s); goal state is retained."
            : " Goal file and lock removed."),
      );
      return;
    }
    case "reopen": {
      const goal = await requireGoal();
      if (goal.status === "active") throw new Error("Goal is already active.");
      const marker = await progressMarker(project).catch(() => goal.lastMarker);
      const updated = await updateGoal(project, (current) => ({
        ...current,
        status: "active",
        driftReopens: current.driftReopens + 1,
        noProgress: 0,
        recoveryPasses: 0,
        diagnosed: false,
        retry: null,
        lastMarker: marker,
        updatedAt: at,
      }));
      if (updated === null) throw new Error("No goal at " + flowRoot(project) + ".");
      const notice =
        updated.driftReopens > MAX_DRIFT_REOPENS
          ? " The automatic reopen budget was already spent; this reopen is manual."
          : "";
      print("Goal reopened from '" + goal.status + "' (reopen " + updated.driftReopens + ")." + notice);
      return;
    }
    case "abandon": {
      const reason = (lastValue(args, "reason") ?? text).trim();
      const flow = await readState(project).catch(() => null);
      const open = flow === null ? [] : openTasks({ goalStatus: "abandoned", tasks: flow.tasks });
      const updated = await updateGoal(project, (goal) => ({
        ...goal,
        status: "abandoned",
        summary: reason === "" ? goal.summary : reason.slice(0, 4000),
        updatedAt: at,
      }));
      if (updated === null) throw new Error("No goal at " + flowRoot(project) + ".");
      if (open.length === 0) await removeTerminalGoal(project);
      print(
        "Goal abandoned." +
          (reason === "" ? "" : " " + reason) +
          (open.length > 0 ? " Goal state is retained while open tasks remain." : " Goal file and lock removed."),
      );
      return;
    }
    default:
      goalUsage();
  }
}

function help(): void {
  print(
    [
      "azflow - single-agent delivery loop",
      "",
      "Usage:",
      "  azflow init [--base main] [--max-parallel 3] [--autonomy full|manual] [--check \"<cmd>\"] [--project PATH]",
      "  azflow add \"<title>\" --touch <glob> [--touch <glob>] [--dep T-0001] [--issue N]",
      "  azflow issue <task> [--body <text>|--body-file <path>] [--label <name>]",
      "  azflow commit <task> --type <type> --scope <scope> --subject \"<imperative>\" [--body <text>] [--breaking <text>] [--skip-check] [--no-push]",
      "  azflow push <task>",
      "  azflow pr <task> [--title <title>] [--ready] [--body <text>|--body-file <path>] [--allow-unverified]",
      "  azflow ready <task>",
      "  azflow plan [--json]",
      "  azflow claim <task> [--agent <name>]",
      "  azflow status [--json]",
      "  azflow review-open <task> [--reviewer <id>] [--ttl 20] [--max-agents 3] [--json]",
      "  azflow review <task> --input <review.json> --reviewer <fresh id> [--engine egm|self] [--scan] [--pr N] [--json]",
      "  azflow review-post <task> [--round N] [--pr N] [--json]",
      "  azflow acceptance-plan <task> --input <plan.json>",
      "  azflow ship <task>|--pr <n> [--dry-run] [--keep-branch] [--verify-issue] [--json]",
      "  azflow next [<task>] [--json]",
      "  azflow recover [--force]",
      "  azflow cleanup [<task>] [--keep-branch]",
      "  azflow goal start|status|next|note|next-step|pause|resume|extend|verify|complete|reopen|abandon",
      "  azflow config [show|keys|set <key> <value>] [--json]",
      "  azflow doctor [--json]",
      "",
      "Ledger: .azflow/state.json (local, git-ignored). GitHub Issue/PR stays the shared record.",
      "Goal: .azflow/goal.json (local, git-ignored). Drives a long run; see `azflow goal`.",
      "Uploads: commit and pr push the task branch automatically; a failed push keeps the commit and",
      "         can be retried with `azflow push`. Reviews post the templated report to the PR.",
    ].join("\n"),
  );
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  switch (args.command) {
    case "init": await init(args); break;
    case "add": await add(args); break;
    case "issue": await issue(args); break;
    case "commit": await commit(args); break;
    case "push": await push(args); break;
    case "pr": await openPullRequest(args); break;
    case "ready": await ready(args); break;
    case "plan": await plan(args); break;
    case "claim": await claim(args); break;
    case "status": await status(args); break;
    case "review": await review(args); break;
    case "review-post": await reviewPost(args); break;
    case "review-open": await reviewOpen(args); break;
    case "acceptance-plan": {
      const id = args.positionals[0];
      const input = lastValue(args, "input");
      if (id === undefined || input === undefined) throw new Error("acceptance-plan requires a task and --input <plan.json>");
      await recordAcceptancePlan(projectRoot(args), id, input, args.flags.has("recover-plan"));
      print("Acceptance plan recorded for " + id);
      break;
    }
    case "ship": await ship(args); break;
    case "next": await next(args); break;
    case "recover": await recover(args); break;
    case "cleanup": {
      const warnings = await cleanupDelivery(projectRoot(args), args.positionals[0], args.flags.has("keep-branch"));
      for (const warning of warnings) process.stderr.write(warning + "\n");
      if (warnings.length > 0) process.exitCode = 1;
      else print("Completed delivery artifacts cleaned.");
      break;
    }
    case "goal": await goalCommand(args); break;
    case "config": await configCommand(args); break;
    case "doctor": await doctor(args); break;
    case "help":
    case "--help":
    case "": help(); break;
    default: throw new Error("unknown command: " + args.command);
  }
}

main().catch((error: unknown) => {
  process.stderr.write((error instanceof Error ? error.message : String(error)) + "\n");
  const exitCode = (error as { exitCode?: unknown }).exitCode;
  process.exitCode = typeof exitCode === "number" ? exitCode : 1;
});
