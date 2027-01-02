/*
 * End-to-end test for the delivery loop command line.
 *
 * GitHub is replaced by a local double wired through AZFLOW_GH: it answers
 * `gh` calls and performs the merge by pushing the task head to the base branch
 * of a local bare remote. That exercises the real order of operations in
 * `azflow ship` - merge, state update, fetch, fast-forward and acceptance - which
 * a unit test cannot reach.
 */
import assert from "node:assert/strict";
import "./acceptance.test.ts";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "..", "..");
const azflow = path.join(root, "plugins", "delivery-loop", "scripts", "azflow.ts");

const run = (
  command: string,
  args: readonly string[],
  cwd: string,
  env: Record<string, string> = {},
): { status: number; stdout: string; stderr: string } => {
  const result = spawnSync(command, [...args], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, ...env },
    windowsHide: true,
  });
  return {
    status: result.status ?? -1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
};

const git = (cwd: string, args: readonly string[], env: Record<string, string> = {}) => {
  const result = run("git", args, cwd, env);
  if (result.status !== 0) {
    throw new Error("git " + args.join(" ") + " failed: " + result.stderr.trim());
  }
  return result.stdout.trim();
};

const GH_SHIM = `
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const args = process.argv.slice(2);
const log = process.env.AZFLOW_SHIM_LOG;
fs.appendFileSync(log, args.join(" ") + "\\n");
const reply = (value) => { process.stdout.write(value + "\\n"); process.exit(0); };
const [group, action] = args;
const issueStatePath = (issue) => process.env.AZFLOW_SHIM_ISSUE_STATE + "-" + issue;
const issueState = (issue) => (fs.existsSync(issueStatePath(issue))
  ? fs.readFileSync(issueStatePath(issue), "utf8").trim()
  : "OPEN");
const prBodyPath = process.env.AZFLOW_SHIM_PR_BODY;
const readBody = () => (fs.existsSync(prBodyPath) ? fs.readFileSync(prBodyPath, "utf8") : "");
const rememberBody = () => {
  const at = args.indexOf("--body");
  if (at !== -1) fs.writeFileSync(prBodyPath, args[at + 1] || "");
};
const commentsPath = process.env.AZFLOW_SHIM_PR_COMMENTS;
const readComments = () => {
  if (!fs.existsSync(commentsPath)) return {};
  try { return JSON.parse(fs.readFileSync(commentsPath, "utf8")); } catch { return {}; }
};
const rememberComment = () => {
  const at = args.indexOf("--body");
  const pr = (group === "issue" ? "issue-" : "") + args[2];
  const comments = readComments();
  const bucket = Array.isArray(comments[pr]) ? comments[pr] : [];
  bucket.push({
    body: at === -1 ? "" : args[at + 1] || "",
    author: { login: "shim-reviewer" },
    createdAt: "2026-01-01T00:00:00.000Z",
  });
  comments[pr] = bucket;
  fs.writeFileSync(commentsPath, JSON.stringify(comments));
};
if (group === "auth" && action === "status") reply("ok");
if (group === "api" && action === "user") reply(process.env.AZFLOW_SHIM_ACTOR ?? "maintainer");
if (group === "issue" && action === "create") reply("https://github.com/acme/demo/issues/" + process.env.AZFLOW_SHIM_ISSUE);
if (group === "issue" && action === "close") {
  if (process.env.AZFLOW_SHIM_ISSUE_CLOSE_FAIL === "1") {
    process.stderr.write("simulated issue close failure"); process.exit(1);
  }
  if (process.env.AZFLOW_SHIM_ISSUE_STUCK !== "1") fs.writeFileSync(issueStatePath(args[2]), "CLOSED");
  reply("");
}
if (group === "issue" && action === "comment") {
  if (process.env.AZFLOW_SHIM_ISSUE_COMMENT_FAIL === "1") {
    process.stderr.write("simulated issue comment failure"); process.exit(1);
  }
  rememberComment(); reply("");
}
if (group === "issue" && action === "reopen") { fs.writeFileSync(issueStatePath(args[2]), "OPEN"); reply(""); }
if (group === "issue" && action === "view") reply(JSON.stringify({ state: issueState(args[2]), comments: readComments()["issue-" + args[2]] || [] }));
if (group === "pr" && action === "create") {
  rememberBody();
  reply("https://github.com/acme/demo/pull/" + process.env.AZFLOW_SHIM_PR);
}
if (group === "pr" && action === "comment") {
  rememberComment();
  reply("");
}
if (group === "pr" && action === "edit") {
  if (process.env.AZFLOW_SHIM_EDIT_FAIL === "1") process.exit(1);
  rememberBody();
  reply("");
}
if (group === "pr" && action === "ready") reply("");
if (group === "pr" && action === "checks") reply("[]");
if (group === "pr" && action === "merge") {
  const push = spawnSync("git", ["-C", process.env.AZFLOW_SHIM_REPO, "push", "origin",
    process.env.AZFLOW_SHIM_HEAD_SHA + ":refs/heads/main"], { encoding: "utf8" });
  if (push.status !== 0) { process.stderr.write(push.stderr || "push failed"); process.exit(1); }
  fs.appendFileSync(process.env.AZFLOW_SHIM_MERGED_PRS,
    process.env.AZFLOW_SHIM_PR + "\\t" + process.env.AZFLOW_SHIM_BRANCH + "\\n");
  reply("merged");
}
if (group === "pr" && action === "view") {
  const comments = readComments();
  const mergeMarker = process.env.AZFLOW_SHIM_PR + "\\t" + process.env.AZFLOW_SHIM_BRANCH;
  const merged = fs.readFileSync(process.env.AZFLOW_SHIM_MERGED_PRS, "utf8").split(/\\r?\\n/).includes(mergeMarker);
  reply(JSON.stringify({
    number: Number(process.env.AZFLOW_SHIM_PR),
    url: "https://github.com/acme/demo/pull/" + process.env.AZFLOW_SHIM_PR,
    author: { login: process.env.AZFLOW_SHIM_AUTHOR ?? "maintainer" },
    title: process.env.AZFLOW_SHIM_TITLE ?? "feat(fixture): add checkout helper",
    body: readBody(),
    headRefName: process.env.AZFLOW_SHIM_BRANCH,
    baseRefName: "main",
    headRefOid: process.env.AZFLOW_SHIM_HEAD_SHA,
    state: merged ? "MERGED" : "OPEN",
    mergeCommit: merged ? { oid: process.env.AZFLOW_SHIM_HEAD_SHA } : null,
    mergeable: "MERGEABLE",
    mergeStateStatus: "CLEAN",
    isDraft: false,
    labels: [],
    comments: comments[String(args[2])] || [],
  }));
}
process.stderr.write("unexpected gh call: " + args.join(" ") + "\\n");
process.exit(1);
`;

async function setup(): Promise<{
  work: string;
  project: string;
  remote: string;
  env: Record<string, string>;
}> {
  const work = await mkdtemp(path.join(tmpdir(), "azflow-cli-"));
  const remote = path.join(work, "origin.git");
  const project = path.join(work, "project");
  const shim = path.join(work, "gh-shim.cjs");
  const log = path.join(work, "gh.log");
  const mergedPrs = path.join(work, "merged-prs.txt");
  git(work, ["init", "--bare", "--initial-branch=main", remote]);
  git(work, ["init", "--initial-branch=main", project]);
  git(project, ["config", "user.email", "test@example.com"]);
  git(project, ["config", "user.name", "Delivery Loop"]);
  git(project, ["config", "core.hooksPath", path.join(project, ".azskills-test-hooks-disabled")]);
  await writeFile(path.join(project, "README.md"), "# demo\n", "utf8");
  git(project, ["add", "."]);
  git(project, ["commit", "-m", "init"]);
  git(project, ["remote", "add", "origin", remote]);
  git(project, ["push", "-u", "origin", "main"]);
  git(remote, ["symbolic-ref", "HEAD", "refs/heads/main"]);
  await writeFile(shim, GH_SHIM, "utf8");
  await writeFile(log, "", "utf8");
  await writeFile(mergedPrs, "", "utf8");
  return {
    work,
    project,
    remote,
    env: {
      AZFLOW_GH: process.execPath + " " + shim,
      AZFLOW_SHIM_LOG: log,
      AZFLOW_SHIM_MERGED_PRS: mergedPrs,
      AZFLOW_SHIM_REPO: project,
      AZFLOW_SHIM_ISSUE: "7",
      AZFLOW_SHIM_PR: "9",
      AZFLOW_SHIM_ISSUE_STATE: path.join(work, "issue-state"),
      AZFLOW_SHIM_PR_BODY: path.join(work, "pr-body.txt"),
      AZFLOW_SHIM_PR_COMMENTS: path.join(work, "pr-comments.json"),
      AZFLOW_SHIM_BRANCH: "issue/t-0001-add-checkout-helper",
      AZFLOW_SHIM_HEAD_SHA: "",
    },
  };
}

const stateFile = (project: string): string => path.join(project, ".azflow", "state.json");

async function main(): Promise<void> {
  const fixture = await setup();
  try {
    await runAssertions(fixture);
  } finally {
    await rm(fixture.work, { recursive: true, force: true });
  }
}

async function runAssertions({ work, project, remote, env }: Awaited<ReturnType<typeof setup>>): Promise<void> {
  const cli = (args: readonly string[], extra: Record<string, string> = {}) => {
    const taskId = args.find((argument) => /^T-\d+$/.test(argument));
    let branch = env.AZFLOW_SHIM_BRANCH ?? "";
    let head = env.AZFLOW_SHIM_HEAD_SHA ?? "";
    let pr = env.AZFLOW_SHIM_PR ?? "";
    const ledgerPath = stateFile(project);
    if (taskId !== undefined && existsSync(ledgerPath)) {
      const ledger = JSON.parse(readFileSync(ledgerPath, "utf8")) as {
        tasks: { id: string; branch: string | null; pr: number | null; review: { headSha: string } | null }[];
      };
      branch = ledger.tasks.find((task) => task.id === taskId)?.branch ?? branch;
      const task = ledger.tasks.find((entry) => entry.id === taskId);
      head = task?.review?.headSha ?? head;
      pr = task?.pr === null || task?.pr === undefined ? pr : String(task.pr);
      if (task?.branch === null && pr !== "") {
        const marker = readFileSync(env.AZFLOW_SHIM_MERGED_PRS ?? "", "utf8").trim().split(/\r?\n/).reverse().find((line) => line.startsWith(pr + "\t"));
        branch = marker?.split("\t")[1] ?? branch;
      }
    }
    const result = run(process.execPath, [azflow, ...args], project, {
      ...env,
      AZFLOW_SHIM_BRANCH: branch,
      AZFLOW_SHIM_HEAD_SHA: head,
      AZFLOW_SHIM_PR: pr,
      AZFLOW_SHIM_TITLE: "feat(fixture): add checkout helper" + (taskId === undefined ? "" : (() => {
        const ledger = JSON.parse(readFileSync(ledgerPath, "utf8")) as { tasks: { id: string; issue: number | null }[] };
        const issue = ledger.tasks.find((task) => task.id === taskId)?.issue;
        return issue === null || issue === undefined ? "" : " (#" + String(issue) + ")";
      })()),
      ...extra,
    });
    return result;
  };
  const must = (args: readonly string[], extra: Record<string, string> = {}) => {
    const result = cli(args, extra);
    if (result.status !== 0) {
      throw new Error("azflow " + args.join(" ") + " failed: " + result.stderr.trim());
    }
    if (args[0] === "add") {
      const id = (JSON.parse(result.stdout) as { id: string }).id;
      const planned = cli(["acceptance-plan", id, "--input", path.join(work, "acceptance-plan.json")]);
      assert.equal(planned.status, 0, planned.stderr);
    }
    return result;
  };

  await writeFile(path.join(work, "acceptance-plan.json"), JSON.stringify({ criteria: [{ name: "checkout result", command: 'node -e "process.exit(0)"' }], version: { decision: "not-needed", reason: "fixture" }, tag: { decision: "not-needed", reason: "fixture" } }), "utf8");
  must(["init"]);
  must(["config", "set", "requiredCleanReviews", "5"]);
  must(["add", "Add checkout helper", "--touch", "src/cart/**"]);
  must(["add", "Add cart badge", "--touch", "src/badge/**", "--dep", "T-0001"]);

  const privateBody = "API_BASE=https://private.invalid";
  const bodyFile = path.join(work, "issue.txt");
  await writeFile(bodyFile, privateBody, "utf8");
  for (const args of [["issue", "T-0001", "--body-file", bodyFile], ["claim", "T-0001", "--label", "Generated with Codex"]]) {
    const rejected = cli(args);
    assert.match(rejected.stderr, /Publication blocked/);
    assert.doesNotMatch(rejected.stderr, /private\.invalid/);
  }
  assert.match(cli(["issue", "T-0001"], { AZFLOW_SHIM_ACTOR: "copilot[bot]" }).stderr, /active GitHub user/);
  assert.doesNotMatch(await readFile(env.AZFLOW_SHIM_LOG ?? "", "utf8"), /issue create/);

  // A task may not start before its dependency merged, nor past the parallel cap.
  const blocked = cli(["claim", "T-0002"]);
  assert.equal(blocked.status, 1, "a task with an unmerged dependency must not start");
  assert.match(blocked.stderr, /depends on unmerged T-0001/);

  // A claim is what starts the delivery contract, so it opens the linked issue
  // itself; a forgotten `azflow issue` step must not leave the work unlinkable.
  const claimedWithIssue = JSON.parse(must(["claim", "T-0001", "--label", "enhancement"]).stdout) as {
    worktree: string;
    branch: string;
  };
  const stateAfterClaim = JSON.parse(await readFile(stateFile(project), "utf8")) as {
    tasks: { id: string; issue: number | null }[];
  };
  assert.equal(stateAfterClaim.tasks.find((task) => task.id === "T-0001")?.issue, 7);
  const claimed = claimedWithIssue;
  await mkdir(path.join(claimed.worktree, "src", "cart"), { recursive: true });
  await writeFile(
    path.join(claimed.worktree, "src", "cart", "total.ts"),
    "export const total = (values: readonly number[]): number =>\n  values.reduce((sum, value) => sum + value, 0);\n",
    "utf8",
  );
  // A commit is refused while the index is empty, and a message the standard
  // forbids is refused before git records anything.
  const emptyStage = cli(["commit", "T-0001", "--type", "feat", "--scope", "cart", "--subject", "add total helper"]);
  assert.equal(emptyStage.status, 1, "an empty staging area must not produce a commit");
  assert.match(emptyStage.stderr, /staging area is empty/);

  git(claimed.worktree, ["add", "."]);

  // A stage is refused when the ledger records no static check at all, so an
  // unconfigured repository cannot commit on the strength of an empty check list.
  const unchecked = cli(["commit", "T-0001", "--type", "feat", "--scope", "cart", "--subject", "add total helper"]);
  assert.equal(unchecked.status, 2, "a commit without configured checks must be refused");
  assert.match(unchecked.stderr, /no static checks are configured/);
  const configured = JSON.parse(await readFile(stateFile(project), "utf8")) as {
    config: { checks: string[] };
  };
  configured.config.checks = ['node -e "process.exit(0)"'];
  await writeFile(stateFile(project), JSON.stringify(configured, null, 2) + "\n", "utf8");

  const vague = cli(["commit", "T-0001", "--type", "feat", "--scope", "cart", "--subject", "update files"]);
  assert.equal(vague.status, 2, "a vague subject must be refused");
  assert.match(vague.stderr, /too vague/);

  const commitArgs = ["commit", "T-0001", "--type", "feat", "--scope", "cart", "--subject", "add total helper", "--skip-check"];
  const identityOverrides: Record<string, string>[] = [
    { GIT_AUTHOR_NAME: "Claude Code" },
    { GIT_COMMITTER_EMAIL: "agent@openai.com" },
  ];
  for (const override of identityOverrides) {
    assert.match(cli(commitArgs, override).stderr, /Publication blocked/);
  }
  assert.match(cli([...commitArgs, "--body", "Co-authored-by: Copilot <bot@example.org>"]).stderr, /blocked/);
  assert.equal(git(claimed.worktree, ["rev-parse", "HEAD"]), git(project, ["rev-parse", "main"]));

  const committed = JSON.parse(
    must(["commit", "T-0001", "--type", "feat", "--scope", "cart", "--subject", "add total helper"]).stdout,
  ) as { header: string; branch: string; pushed: boolean };
  assert.equal(committed.header, "feat(cart): add total helper");
  assert.equal(committed.pushed, true, "commit uploads the task branch automatically");
  assert.equal(git(claimed.worktree, ["log", "-1", "--format=%s"]), "feat(cart): add total helper");
  assert.match(git(claimed.worktree, ["log", "-1", "--format=%b"]), /Refs: #7/, "the commit cites the issue");
  assert.equal(
    git(remote, ["rev-parse", "refs/heads/" + claimed.branch]),
    git(claimed.worktree, ["rev-parse", "HEAD"]),
    "the commit is already on the remote",
  );

  await writeFile(path.join(claimed.worktree, "src", "cart", "empty.ts"), "export const empty: readonly number[] = [];\n", "utf8");
  git(claimed.worktree, ["add", "src/cart/empty.ts"]);
  const unscoredHead = cli(["commit", "T-0001", "--type", "feat", "--scope", "cart", "--subject", "add empty list"]);
  assert.equal(unscoredHead.status, 0, "repair commits can precede review of the cumulative branch diff");

  // A pull request cannot be opened before its reviewed head is recorded. It
  // still uploads the task branch first, so a retry only needs the review.
  const early = cli(["pr", "T-0001"]);
  assert.equal(early.status, 1, "pr before review must fail");
  assert.match(early.stderr, /review is not recorded yet/);
  assert.equal(
    git(remote, ["rev-parse", "refs/heads/" + claimed.branch]),
    git(claimed.worktree, ["rev-parse", "HEAD"]),
    "pr pushed the branch before refusing the missing review",
  );

  const headSha = git(claimed.worktree, ["rev-parse", "HEAD"]);

  // Opening the pull request is when the stage stops being private, so the
  // project checks and the review must already be on record by then.
  const unreviewed = cli(["pr", "T-0001"]);
  assert.equal(unreviewed.status, 1, "pr before any record must fail");
  assert.match(unreviewed.stderr, /review is not recorded yet/);
  const reviewInput = {
    headSha: "",
    round: 1,
    diffFiles: [],
    reviewedFiles: ["src/cart/total.ts", "src/cart/empty.ts"],
    findings: [],
    carryOver: [],
    probes: [
      { id: "boundary", status: "passed", note: "empty list returns 0" },
      { id: "error-path", status: "na", note: "no error path in a pure fold" },
      { id: "resource", status: "na", note: "no allocation held" },
      { id: "concurrency", status: "na", note: "pure function" },
      { id: "regression", status: "passed", note: "new file only" },
      { id: "security", status: "na", note: "no external input" },
    ],
    dimensions: [
      { id: "correctness", status: "pass", note: "fold matches the sum contract" },
      { id: "performance", status: "pass", note: "single pass, no copies" },
      { id: "discipline", status: "pass", note: "typed, no any" },
      { id: "readability", status: "pass", note: "one expression, named" },
    ],
    verification: { command: "node --test", exitCode: 0, output: "pass 1" },
    previous: null,
    engine: "egm",
    reviewers: [
      { id: "egm-implementation-readiness", persona: "implementation_readiness", status: "completed", freshContext: true, filesRead: ["src/cart/total.ts", path.join(root, "plugins/delivery-loop/agents/implementation_readiness.md")] },
      { id: "egm-codebase-details", persona: "codebase_details", status: "completed", freshContext: true, filesRead: ["src/cart/total.ts", path.join(root, "plugins/delivery-loop/agents/codebase_details.md")] },
      { id: "egm-style", persona: "style", status: "completed", freshContext: true, filesRead: ["src/cart/total.ts", path.join(root, "plugins/delivery-loop/agents/style.md")] },
    ],
  };
  const inputPath = path.join(work, "review.json");
  await writeFile(inputPath, JSON.stringify(reviewInput, null, 2), "utf8");
  const firstRoundPath = path.join(work, "review-first-round.json");
  await writeFile(firstRoundPath, JSON.stringify({ ...reviewInput, round: 2 }, null, 2), "utf8");
  const stalePath = path.join(work, "review-stale.json");
  await writeFile(
    stalePath,
    JSON.stringify({ ...reviewInput, headSha: "0000000000000000000000000000000000000000" }, null, 2),
    "utf8",
  );
  const noReviewer = cli(["review", "T-0001", "--input", inputPath]);
  assert.equal(noReviewer.status, 1, "a review without a reviewer id must fail");
  assert.match(noReviewer.stderr, /requires --reviewer/);
  const privateReview = cli(["review", "T-0001", "--no-post"]);
  assert.notEqual(privateReview.status, 0, "reviews cannot opt out of public scored evidence");
  assert.match(privateReview.stderr, /public|no-post/i);

  const selfReview = cli(["review", "T-0001", "--input", inputPath, "--reviewer", "primary"]);
  assert.equal(selfReview.status, 1, "the implementer may not review its own artifact");
  assert.match(selfReview.stderr, /is the implementer/);

  const stale = cli(["review", "T-0001", "--input", stalePath, "--reviewer", "reviewer-1"]);
  assert.equal(stale.status, 1, "a stale review head must fail");

  const withoutWorktree = cli(["review", "T-0002", "--input", inputPath]);
  assert.equal(withoutWorktree.status, 1, "a review without a claimed worktree must fail");
  assert.match(withoutWorktree.stderr, /requires a claimed worktree/);

  const skippedFirstRound = cli(["review", "T-0001", "--input", firstRoundPath, "--reviewer", "reviewer-1"]);
  assert.equal(skippedFirstRound.status, 1, "the first review must be round 1");
  assert.match(skippedFirstRound.stderr, /must be round 1/);
  const partialBase = cli(["review", "T-0001", "--input", inputPath, "--reviewer", "reviewer-1", "--base", "HEAD^"]);
  assert.equal(partialBase.status, 1, "a review cannot exclude earlier branch commits");
  assert.match(partialBase.stderr, /cumulative diff from the configured base/);
  const emptyBase = cli(["review", "T-0001", "--input", inputPath, "--reviewer", "reviewer-1", "--base", "HEAD"]);
  assert.equal(emptyBase.status, 1, "a review cannot use the head as its base");
  assert.match(emptyBase.stderr, /cumulative diff from the configured base/);

  // Independent review runs behind a short-lived window. Opening it records the
  // current head, and the window is what lets the EGM reviewers spawn.
  const reviewOpenBad = cli(["review-open", "T-9999"]);
  assert.equal(reviewOpenBad.status, 1, "review-open on an unknown task must fail");
  const openedWindow = JSON.parse(
    must(["review-open", "T-0001", "--reviewer", "egm-goldfish", "--json"]).stdout,
  ) as { window: { taskId: string; headSha: string; engine: string; reviewers: { id: string; persona: string; instructionFile: string }[] } };
  assert.equal(openedWindow.window.taskId, "T-0001");
  assert.equal(openedWindow.window.headSha, headSha);
  assert.equal(openedWindow.window.engine, "egm");
  assert.deepEqual(openedWindow.window.reviewers.map((entry) => entry.persona), ["implementation_readiness", "codebase_details", "style"]);
  assert.ok(openedWindow.window.reviewers.every((entry) => existsSync(entry.instructionFile)), "review roles resolve to bundled EGM instructions");
  must(["review", "T-0001", "--input", inputPath, "--scan", "--reviewer", "reviewer-1"]);
  assert.match(cli(["pr", "T-0001", "--body-file", bodyFile]).stderr, /blocked/);
  assert.match(cli(["pr", "T-0001", "--title", "feat(cart): add totals via ChatGPT (#7)"]).stderr, /blocked/);
  assert.doesNotMatch(await readFile(env.AZFLOW_SHIM_LOG ?? "", "utf8"), /pr create/);
  // Opening the pull request is when the stage stops being private, so the
  // project checks must already be on record by then.
  const opened = JSON.parse(must(["pr", "T-0001"]).stdout) as { pr: number; draft: boolean };
  assert.equal(opened.pr, 9);
  assert.equal(opened.draft, true, "a pull request opens as a draft");
  const draftLog = await readFile(env.AZFLOW_SHIM_LOG ?? "", "utf8");
  assert.ok(draftLog.includes("pr create --title"), "the pull request is created by gh");
  assert.ok(draftLog.includes("--draft"), "the pull request opens as a draft");
  assert.match(
    draftLog,
    /pr create --title feat\(cart\): add total helper \(#7\)/,
    "the title follows the conventional commit header and names the issue",
  );
  assert.ok(draftLog.includes("--body ## Linked Issue"), "the body opens with the fixed first section");
  assert.ok(draftLog.includes("pr comment 9"), "the recorded review report is posted as the first comment");
  assert.doesNotMatch(draftLog, /reviewer-1|Review engine:|the agent opens/);
  for (const section of [
    "## Change summary",
    "## Verification & Dependencies",
    "## Review conclusion",
    "## Permission Notice",
  ]) {
    assert.ok(draftLog.includes(section), "the body carries " + section);
  }
  assert.ok(!draftLog.includes("exclusive human privilege"), "the notice no longer defers the merge");
  assert.ok(draftLog.includes("Refs #7:"), "the body references the linked issue");
  assert.ok(/\(exit 0\)/.test(draftLog), "the body records the verification outcome");
  must(["ready", "T-0001"]);

  const state = JSON.parse(await readFile(stateFile(project), "utf8")) as {
    tasks: { id: string; status: string; issue: number | null; pr: number | null; review: { verdict: string; headSha: string; score: number } | null }[];
  };
  const task = state.tasks[0];
  assert.ok(task);
  assert.equal(task.issue, 7);
  assert.equal(task.pr, 9);
  assert.equal(task.review?.verdict, "PASS");
  assert.equal(task.review?.headSha, headSha);


  const replayedRound = cli(["review", "T-0001", "--input", inputPath, "--reviewer", "reviewer-1"]);
  assert.equal(replayedRound.status, 1, "a review round may not be replayed");
  assert.match(replayedRound.stderr, /must advance by one/);

  const missingPreviousPath = path.join(work, "review-missing-previous.json");
  await writeFile(
    missingPreviousPath,
    JSON.stringify({ ...reviewInput, round: 2 }, null, 2),
    "utf8",
  );
  const missingPrevious = cli(["review", "T-0001", "--input", missingPreviousPath, "--reviewer", "reviewer-1"]);
  assert.equal(missingPrevious.status, 1, "a later review must carry the previous record");
  assert.match(missingPrevious.stderr, /must include a previous record/);

  const mismatchedPreviousPath = path.join(work, "review-mismatched-previous.json");
  await writeFile(
    mismatchedPreviousPath,
    JSON.stringify(
      { ...reviewInput, round: 2, previous: { score: (task.review?.score ?? 0) + 0.01, resolved: [] } },
      null,
      2,
    ),
    "utf8",
  );
  const mismatchedPrevious = cli(["review", "T-0001", "--input", mismatchedPreviousPath, "--reviewer", "reviewer-1"]);
  assert.equal(mismatchedPrevious.status, 1, "a later review must match the recorded score");
  assert.match(mismatchedPrevious.stderr, /does not match recorded round/);

  const pendingConvergence = cli(["ship", "T-0001", "--json", "--dry-run"], { AZFLOW_SHIM_HEAD_SHA: headSha });
  assert.equal(pendingConvergence.status, 2);
  assert.ok((JSON.parse(pendingConvergence.stdout) as { failed: string[] }).failed.includes("review-convergence"));
  for (let round = 2; round <= 5; round += 1) {
    await writeFile(inputPath, JSON.stringify({ ...reviewInput, round, previous: { score: 5, resolved: [] } }), "utf8");
    must(["review-open", "T-0001"]);
    const outcome = JSON.parse(must(["review", "T-0001", "--input", inputPath, "--reviewer", "reviewer-" + round, "--json"]).stdout) as {
      record: { cleanStreak: number };
    };
    assert.equal(outcome.record.cleanStreak, round);
  }
  assert.match(cli(["review-open", "T-0001"]).stderr, /already converged/);
  assert.match(must(["next", "T-0001"]).stdout, /azflow ship T-0001/);

  // Ship repairs a missing issue link, but still refuses a self-review or a
  // commit that bypassed azflow. The dry run predicts the repair without
  // mutating the remote; the real run writes the repaired body before merging.
  const bodyPath = env.AZFLOW_SHIM_PR_BODY ?? "";
  const savedBody = await readFile(bodyPath, "utf8");
  const shipArgs = ["ship", "T-0001"];
  const pullRequestOverrides: Record<string, string>[] = [
    { AZFLOW_SHIM_TITLE: "Generated by ChatGPT" },
    { AZFLOW_SHIM_AUTHOR: "copilot[bot]" },
  ];
  for (const override of pullRequestOverrides) {
    assert.match(cli(shipArgs, { AZFLOW_SHIM_HEAD_SHA: headSha, ...override }).stderr, /Publication blocked/);
  }
  const closingTitle = cli(shipArgs, { AZFLOW_SHIM_HEAD_SHA: headSha, AZFLOW_SHIM_TITLE: "feat(cart): finish checkout; Closes #7" });
  assert.notEqual(closingTitle.status, 0, "a live edited PR title cannot become an issue-closing squash subject");
  assert.match(closingTitle.stderr, /title.*auto-close/i);
  assert.notEqual(cli(shipArgs, { AZFLOW_SHIM_HEAD_SHA: headSha, AZFLOW_SHIM_EDIT_FAIL: "1" }).status, 0);
  assert.doesNotMatch(await readFile(env.AZFLOW_SHIM_LOG ?? "", "utf8"), /pr merge/);
  await writeFile(bodyPath, "## Change summary\n\nBody was edited by hand.\n", "utf8");
  const unlinked = cli(["ship", "T-0001", "--json", "--dry-run"], { AZFLOW_SHIM_HEAD_SHA: headSha });
  assert.equal(unlinked.status, 0, "dry-run should predict the automatic issue-link repair");
  assert.ok(
    !(JSON.parse(unlinked.stdout) as { failed: string[] }).failed.includes("issue-linked"),
    "the issue-linked gate should pass when ship can repair the body",
  );
  assert.match(unlinked.stdout, /will restore it before merging/);
  assert.equal(await readFile(bodyPath, "utf8"), "## Change summary\n\nBody was edited by hand.\n");
  await writeFile(bodyPath, savedBody, "utf8");

  const withSelfReview = JSON.parse(await readFile(stateFile(project), "utf8")) as {
    tasks: { id: string; owner: string; review: { reviewer: string } | null }[];
  };
  const firstRecord = withSelfReview.tasks.find((item) => item.id === "T-0001");
  if (firstRecord === undefined || firstRecord.review === null) {
    throw new Error("T-0001 must exist with a recorded review");
  }
  firstRecord.review.reviewer = firstRecord.owner;
  await writeFile(stateFile(project), JSON.stringify(withSelfReview, null, 2) + "\n", "utf8");
  const selfReviewed = cli(["ship", "T-0001", "--json", "--dry-run"], { AZFLOW_SHIM_HEAD_SHA: headSha });
  assert.equal(selfReviewed.status, 2, "a review signed by the implementer must not merge");
  assert.ok((JSON.parse(selfReviewed.stdout) as { failed: string[] }).failed.includes("reviewer-independent"));
  firstRecord.review.reviewer = "reviewer-1";
  await writeFile(stateFile(project), JSON.stringify(withSelfReview, null, 2) + "\n", "utf8");

  await writeFile(path.join(claimed.worktree, "src", "cart", "bypass.ts"), "export const bypass = true;\n", "utf8");
  git(claimed.worktree, ["add", "src/cart/bypass.ts"]);
  git(claimed.worktree, ["commit", "-m", "feat(cart): bypass the loop"]);
  const bypassed = git(claimed.worktree, ["rev-parse", "HEAD"]);
  const unscoredShip = cli(["ship", "T-0001", "--json", "--dry-run"], { AZFLOW_SHIM_HEAD_SHA: bypassed });
  assert.equal(unscoredShip.status, 2, "a commit the loop never scored must not merge");
  assert.ok((JSON.parse(unscoredShip.stdout) as { failed: string[] }).failed.includes("stage-reviews"));
  git(claimed.worktree, ["commit", "--allow-empty", "-m", "feat: add note"], { GIT_AUTHOR_NAME: "Copilot" });
  git(claimed.worktree, ["commit", "--allow-empty", "-m", "fix: follow up"]);
  const contaminatedHead = git(claimed.worktree, ["rev-parse", "HEAD"]);
  assert.match(cli(["push", "T-0001"]).stderr, /Publication blocked/);
  assert.match(cli(["ship", "T-0001", "--dry-run"], { AZFLOW_SHIM_HEAD_SHA: contaminatedHead }).stderr, /Publication blocked/);
  assert.equal(git(remote, ["rev-parse", "refs/heads/" + claimed.branch]), headSha);
  git(claimed.worktree, ["reset", "--hard", headSha]);
  const reviewedState = JSON.parse(await readFile(stateFile(project), "utf8")) as {
    tasks: { id: string; stageReviews: Record<string, { reviewer: string }> }[];
  };
  const reviewedTask = reviewedState.tasks.find((item) => item.id === "T-0001");
  assert.deepEqual(Object.keys(reviewedTask?.stageReviews ?? {}), [headSha], "each commit carries one stage record before delivery");
  assert.equal(Object.values(reviewedTask?.stageReviews ?? {})[0]?.reviewer, "reviewer-5");

  const shipped = must(["ship", "T-0001"], { AZFLOW_SHIM_HEAD_SHA: headSha });
  assert.doesNotMatch(await readFile(env.AZFLOW_SHIM_LOG ?? "", "utf8"), /issue close 7/, "merge alone cannot close the issue");
  const awaitingAcceptance = JSON.parse(await readFile(stateFile(project), "utf8")) as { tasks: { status: string }[] };
  assert.equal(awaitingAcceptance.tasks[0]?.status, "merged-issue-open");
  must(["ship", "T-0001", "--verify-issue"]);
  assert.match(shipped.stdout, /Merged and synced main/);
  assert.equal((await import("node:fs")).existsSync(claimed.worktree), false, "merged task worktree is removed");
  assert.equal(git(project, ["branch", "--list", claimed.branch]), "", "merged local branch is removed");
  assert.equal(git(remote, ["for-each-ref", "--format=%(refname:short)", "refs/heads/" + claimed.branch]), "", "merged remote branch is removed");
  must(["config", "set", "requiredCleanReviews", "1"]);
  const log = await readFile(env.AZFLOW_SHIM_LOG ?? "", "utf8");
  assert.match(log, /pr merge 9 --squash/);
  assert.ok(log.includes("--match-head-commit " + headSha));
  assert.doesNotMatch(log, /pr merge 9 --squash --delete-branch/);
  assert.match(log, /issue close 7/);
  assert.match(log, /issue view 7 --json state/, "ship proves the issue closed after merging");
  assert.match(log, /pr edit 9 --body ## Linked Issue/, "ship refreshes the body before merging");

  const merged = JSON.parse(await readFile(stateFile(project), "utf8")) as {
    tasks: { status: string; review: { verdict: string } | null }[];
  };
  assert.equal(merged.tasks[0]?.status, "merged");
  assert.equal(git(remote, ["rev-parse", "refs/heads/main"]), headSha, "base carries the merged commit");
  assert.equal(git(project, ["rev-parse", "main"]), headSha, "local base fast-forwarded");
  assert.equal(git(project, ["rev-parse", "--abbrev-ref", "HEAD"]), "main");

  // A recorded verification that exited non-zero blocks the pull request. The
  // escape opens it on purpose, and the blocking issues stay in the body.
  const second = JSON.parse(must(["claim", "T-0002", "--issue", "8"], { AZFLOW_SHIM_ISSUE: "8" }).stdout) as {
    worktree: string;
    branch: string;
  };
  await mkdir(path.join(second.worktree, "src", "badge"), { recursive: true });
  await writeFile(
    path.join(second.worktree, "src", "badge", "count.ts"),
    "export const count = (items: readonly unknown[]): number => items.length;\n",
    "utf8",
  );
  git(second.worktree, ["add", "."]);
  must(["commit", "T-0002", "--type", "feat", "--scope", "badge", "--subject", "add count helper"]);
  assert.equal(
    git(remote, ["rev-parse", "refs/heads/" + second.branch]),
    git(second.worktree, ["rev-parse", "HEAD"]),
    "the second task branch was uploaded by commit",
  );
  const secondHead = git(second.worktree, ["rev-parse", "HEAD"]);
  const redInput = {
    ...reviewInput,
    headSha: secondHead,
    reviewedFiles: ["src/badge/count.ts"],
    // No review window is open and no reviewer is attested, so this round must
    // fail on the independent-review gate as well as the red verification.
    reviewers: [],
    verification: { command: "node --test", exitCode: 1, output: "fail 1" },
  };
  const redPath = path.join(work, "review-red.json");
  await writeFile(redPath, JSON.stringify(redInput, null, 2), "utf8");
  const redReview = cli(["review", "T-0002", "--input", redPath, "--scan", "--reviewer", "reviewer-1"]);
  assert.equal(redReview.status, 2, "a red verification scores FAIL");
  assert.match(
    redReview.stdout,
    /Independent \(EGM\) review not attested/,
    "a review without an open window and valid attestation cannot pass",
  );
  const redPull = cli(["pr", "T-0002"], { AZFLOW_SHIM_PR: "10" });
  assert.equal(redPull.status, 1, "a red verification must not open the pull request");
  assert.match(redPull.stderr, /did not exit 0/);
  const forced = JSON.parse(must(["pr", "T-0002", "--allow-unverified"], { AZFLOW_SHIM_PR: "10" }).stdout) as {
    pr: number;
  };
  assert.equal(forced.pr, 10);
  const forcedLog = await readFile(env.AZFLOW_SHIM_LOG ?? "", "utf8");
  assert.match(forcedLog, /pr create --title feat\(badge\): add count helper \(#8\)/);


  // A stage is only named when the configured static checks are green. The
  // ledger records the failing command, so no message is produced from it.
  must(["add", "Add note reader", "--touch", "src/notes/**"]);
  const third = JSON.parse(must(["claim", "T-0003", "--issue", "11"], { AZFLOW_SHIM_ISSUE: "11" }).stdout) as {
    worktree: string;
    branch: string;
  };
  await mkdir(path.join(third.worktree, "src", "notes"), { recursive: true });
  await writeFile(path.join(third.worktree, "src", "notes", "read.ts"), "export const read = 1;\n", "utf8");
  git(third.worktree, ["add", "."]);
  const headBefore = git(third.worktree, ["rev-parse", "HEAD"]);
  const ledger = JSON.parse(await readFile(stateFile(project), "utf8")) as {
    config: { checks: string[] };
  };
  ledger.config.checks = ['node -e "process.exit(3)"'];
  await writeFile(stateFile(project), JSON.stringify(ledger, null, 2) + "\n", "utf8");
  const redCheck = cli(["commit", "T-0003", "--type", "feat", "--scope", "notes", "--subject", "add note reader"]);
  assert.equal(redCheck.status, 2, "a failing static check must not record a stage");
  assert.match(redCheck.stderr, /static check failed: node -e/);
  assert.equal(git(third.worktree, ["rev-parse", "HEAD"]), headBefore, "the red stage left no commit");
  ledger.config.checks = ['node -e "process.exit(0)"'];
  const thirdBeforeCommit = (ledger as { config: { checks: string[] }; tasks: { id: string; review: unknown }[] }).tasks.find((task) => task.id === "T-0003");
  assert.ok(thirdBeforeCommit !== undefined);
  thirdBeforeCommit.review = { headSha: headBefore, round: 1, score: 5, verdict: "PASS", at: new Date().toISOString(), engine: "egm", cleanStreak: 5 };
  await writeFile(stateFile(project), JSON.stringify(ledger, null, 2) + "\n", "utf8");
  const green = must(["commit", "T-0003", "--type", "feat", "--scope", "notes", "--subject", "add note reader"]);
  assert.match(green.stdout, /"command": "node -e /, "the recorded stage cites the check it ran");
  assert.notEqual(git(third.worktree, ["rev-parse", "HEAD"]), headBefore, "the green stage recorded a commit");
  const headAfterGreen = git(third.worktree, ["rev-parse", "HEAD"]);
  const afterCommit = JSON.parse(await readFile(stateFile(project), "utf8")) as { tasks: { id: string; review: { round: number; score: number; cleanStreak: number } }[] };
  const committedThird = afterCommit.tasks.find((task) => task.id === "T-0003");
  assert.equal(committedThird?.review.cleanStreak, 0);
  assert.equal(committedThird?.review.round, 1);
  assert.equal(committedThird?.review.score, 5);
  assert.match(must(["next", "T-0003"]).stdout, /azflow review-open T-0003/);

  // A stage must stay inside the task's declared touch scopes, so a commit can
  // never smuggle a file the lease did not cover into the branch.
  await writeFile(path.join(third.worktree, "src", "cart", "total.ts"), "export const total = 0;\n", "utf8");
  git(third.worktree, ["add", "src/cart/total.ts"]);
  const outOfScope = cli([
    "commit",
    "T-0003",
    "--type",
    "feat",
    "--scope",
    "cart",
    "--subject",
    "add cart total helper",
  ]);
  assert.equal(outOfScope.status, 2, "a commit outside the task's touch scopes is refused");
  assert.match(outOfScope.stderr, /outside the declared touch scopes/);
  assert.match(
    git(third.worktree, ["diff", "--cached", "--name-only"]),
    /src\/cart\/total\.ts/,
    "the refused stage stays staged",
  );
  assert.equal(git(third.worktree, ["rev-parse", "HEAD"]), headAfterGreen, "the refused stage made no commit");

  // A merge that cannot prove its issue closed is reported, not accepted.
  must(["add", "Add writer helper", "--touch", "src/writer/**"]);
  const fourth = JSON.parse(must(["claim", "T-0004", "--issue", "12"], { AZFLOW_SHIM_ISSUE: "12" }).stdout) as {
    worktree: string;
    branch: string;
  };
  await mkdir(path.join(fourth.worktree, "src", "writer"), { recursive: true });
  await writeFile(
    path.join(fourth.worktree, "src", "writer", "write.ts"),
    "export const write = (value: string): string => value;\n",
    "utf8",
  );
  git(fourth.worktree, ["add", "."]);
  must(["commit", "T-0004", "--type", "feat", "--scope", "writer", "--subject", "add write helper"]);
  const fourthHead = git(fourth.worktree, ["rev-parse", "HEAD"]);
  const cleanPath = path.join(work, "review-clean.json");
  await writeFile(
    cleanPath,
    JSON.stringify({
      ...reviewInput,
      headSha: fourthHead,
      reviewedFiles: ["src/writer/write.ts"],
      reviewers: reviewInput.reviewers.map((reviewer) => ({
        ...reviewer,
        filesRead: ["src/writer/write.ts", path.join(root, "plugins/delivery-loop/agents", reviewer.persona + ".md")],
      })),
    }, null, 2),
    "utf8",
  );
  must(["review-open", "T-0004", "--reviewer", "egm-goldfish"]);
  must(["review", "T-0004", "--input", cleanPath, "--scan", "--reviewer", "reviewer-2"]);
  must(["pr", "T-0004"], { AZFLOW_SHIM_PR: "11" });
  must(["ready", "T-0004"]);
  const stuck = cli(["ship", "T-0004"], { AZFLOW_SHIM_HEAD_SHA: fourthHead, AZFLOW_SHIM_ISSUE_STUCK: "1" });
  assert.equal(stuck.status, 0, "a merge completes only the merge stage");
  assert.match(stuck.stderr, /Issue remains open pending acceptance/);

  // The delayed-closure path repairs exactly that one status and nothing else.
  const dryAcceptance = cli(["ship", "T-0004", "--verify-issue", "--dry-run"]);
  assert.equal(dryAcceptance.status, 0, dryAcceptance.stderr);
  assert.doesNotMatch(await readFile(env.AZFLOW_SHIM_LOG ?? "", "utf8"), /issue close 12/);
  const blockedAcceptance = cli(["ship", "T-0004", "--verify-issue"], { AZFLOW_SHIM_ISSUE_STUCK: "1" });
  assert.equal(blockedAcceptance.status, 1);
  assert.match(blockedAcceptance.stderr, /closure is unconfirmed/);
  const recovered = must(["ship", "T-0004", "--verify-issue"]);
  const recoveredState = JSON.parse(await readFile(stateFile(project), "utf8")) as {
    tasks: { id: string; status: string }[];
  };
  assert.equal(recoveredState.tasks.find((item) => item.id === "T-0004")?.status, "merged");

  // A verified branch must never stall on a missing pull request: `gh pr create`
  // is refused inside the project, so ship opens the pull request itself and
  // then judges the very pull request it just opened.
  must(["add", "Add token helper", "--touch", "src/token/**"]);
  const fifth = JSON.parse(must(["claim", "T-0005"], { AZFLOW_SHIM_ISSUE: "13" }).stdout) as {
    worktree: string;
    branch: string;
  };
  await mkdir(path.join(fifth.worktree, "src", "token"), { recursive: true });
  await writeFile(
    path.join(fifth.worktree, "src", "token", "token.ts"),
    "export const token = (value: string): string => value.trim();\n",
    "utf8",
  );
  git(fifth.worktree, ["add", "."]);
  must(["commit", "T-0005", "--type", "feat", "--scope", "token", "--subject", "add token helper"]);
  const fifthHead = git(fifth.worktree, ["rev-parse", "HEAD"]);
  const fifthReviewPath = path.join(work, "review-fifth.json");
  await writeFile(
    fifthReviewPath,
    JSON.stringify({
      ...reviewInput,
      headSha: fifthHead,
      reviewedFiles: ["src/token/token.ts"],
      reviewers: reviewInput.reviewers.map((reviewer) => ({
        ...reviewer,
        filesRead: ["src/token/token.ts", path.join(root, "plugins/delivery-loop/agents", reviewer.persona + ".md")],
      })),
    }, null, 2),
    "utf8",
  );
  must(["review-open", "T-0005", "--reviewer", "egm-goldfish"]);
  must(["review", "T-0005", "--input", fifthReviewPath, "--scan", "--reviewer", "reviewer-3"]);
  const beforeShip = JSON.parse(await readFile(stateFile(project), "utf8")) as {
    tasks: { id: string; pr: number | null; status: string }[];
  };
  assert.equal(
    beforeShip.tasks.find((item) => item.id === "T-0005")?.pr,
    null,
    "the task reaches ship without any pull request",
  );

  // A dry run cannot judge gates without the pull request, so it says so instead
  // of opening one; only the live run creates it.
  const fifthDry = cli(["ship", "T-0005", "--json", "--dry-run"], { AZFLOW_SHIM_HEAD_SHA: fifthHead });
  assert.equal(fifthDry.status, 1, "a dry run must not open a pull request");
  assert.match(fifthDry.stderr, /a live ship opens one automatically/);

  const fifthReviewReportPaths = ["json", "md"].map((extension) => path.join(project, ".azflow", "reviews", "T-0005-r1." + extension));
  const fifthReviewReports = await Promise.all(fifthReviewReportPaths.map((report) => readFile(report, "utf8")));
  const shippedFifth = must(["ship", "T-0005", "--keep-branch"], { AZFLOW_SHIM_HEAD_SHA: fifthHead, AZFLOW_SHIM_PR: "12" });
  assert.match(shippedFifth.stderr, /opened pull request #12 for T-0005/, "ship announces the open on stderr");
  assert.match(shippedFifth.stdout, /Merged and synced main/);
  const fifthLog = await readFile(env.AZFLOW_SHIM_LOG ?? "", "utf8");
  assert.match(fifthLog, /pr create --title feat\(token\): add token helper \(#13\)/);
  assert.match(fifthLog, /Refs #13/, "the automatic pull request references the linked issue");
  const fifthCreate = fifthLog.split("\n").find((line) => line.includes("pr create --title feat(token)")) ?? "";
  assert.ok(fifthCreate !== "" && !fifthCreate.includes("--draft"), "the automatic pull request is ready, not a draft");
  assert.match(fifthLog, /pr merge 12 --squash/);
  assert.doesNotMatch(fifthLog, /pr merge 12 --squash --delete-branch/);
  const fifthState = JSON.parse(await readFile(stateFile(project), "utf8")) as {
    tasks: { id: string; pr: number | null; status: string }[];
  };
  const fifthTask = fifthState.tasks.find((item) => item.id === "T-0005");
  assert.equal(fifthTask?.pr, 12, "ship records the pull request it opened");
  assert.equal(fifthTask?.status, "merged-issue-open");
  assert.equal(existsSync(fifth.worktree), false, "keep-branch still removes the worktree");
  assert.notEqual(git(project, ["branch", "--list", fifth.branch]), "", "keep-branch preserves the local branch");
  assert.notEqual(git(remote, ["for-each-ref", "--format=%(refname:short)", "refs/heads/" + fifth.branch]), "", "keep-branch preserves the remote branch");
  const changedCleanup = cli(["cleanup", "T-0005"], { AZFLOW_SHIM_HEAD_SHA: headSha, AZFLOW_SHIM_PR: "12" });
  assert.equal(changedCleanup.status, 1, "cleanup retains a branch whose head differs from the merged head");
  assert.match(changedCleanup.stderr, /branch changed after merge; retained/);
  assert.match(must(["next", "T-0005"]).stdout, /azflow cleanup T-0005/);
  const reviewsDirectory = path.join(project, ".azflow", "reviews");
  await mkdir(reviewsDirectory, { recursive: true });
  const leftoverReview = path.join(reviewsDirectory, "T-0005-r9.json");
  const leftoverWindow = path.join(project, ".azflow", "review-window.json");
  const staleStateTemp = path.join(project, ".azflow", "state.json.abcdef123456.tmp");
  const staleGoalTemp = path.join(project, ".azflow", "goal.json.abcdef123456.tmp");
  const freshStateTemp = path.join(project, ".azflow", "state.json.012345abcdef.tmp");
  for (const temp of [staleStateTemp, staleGoalTemp, freshStateTemp]) await writeFile(temp, "partial\n", "utf8");
  const old = new Date(Date.now() - 60_000);
  await Promise.all([staleStateTemp, staleGoalTemp].map((temp) => utimes(temp, old, old)));
  await writeFile(leftoverReview, "{}\n", "utf8");
  await writeFile(leftoverWindow, JSON.stringify({ taskId: "T-0005" }) + "\n", "utf8");
  const publicationDebtState = JSON.parse(await readFile(stateFile(project), "utf8")) as {
    tasks: { id: string; unpublishedReviewRounds?: number[] }[];
  };
  publicationDebtState.tasks.find((task) => task.id === "T-0005")!.unpublishedReviewRounds = [1];
  await writeFile(stateFile(project), JSON.stringify(publicationDebtState), "utf8");
  await Promise.all(fifthReviewReportPaths.map((report, index) => writeFile(report, fifthReviewReports[index]!, "utf8")));
  const residueCleanup = cli(["cleanup", "T-0005"], { AZFLOW_SHIM_HEAD_SHA: fifthHead, AZFLOW_SHIM_PR: "12" });
  assert.equal(residueCleanup.status, 1, "fresh atomic temp files keep cleanup pending");
  assert.match(residueCleanup.stderr, /atomic temporary files remain/);
  assert.match(residueCleanup.stderr, /retry: azflow cleanup T-0005/);
  const pendingAfterResidue = JSON.parse(await readFile(stateFile(project), "utf8")) as {
    tasks: { id: string; cleanupPending?: boolean; notes: string }[];
  };
  const pendingTask = pendingAfterResidue.tasks.find((item) => item.id === "T-0005");
  assert.equal(pendingTask?.cleanupPending, true, "verified residue remains pending in the ledger");
  assert.match(pendingTask?.notes ?? "", /state\.json\.012345abcdef\.tmp/);
  assert.equal(existsSync(staleStateTemp), false, "stale ledger temp is safely removed");
  assert.equal(existsSync(staleGoalTemp), false, "stale goal temp is safely removed");
  await utimes(freshStateTemp, old, old);
  must(["cleanup", "T-0005"], { AZFLOW_SHIM_HEAD_SHA: fifthHead, AZFLOW_SHIM_PR: "12" });
  assert.equal(git(project, ["branch", "--list", fifth.branch]), "", "explicit retry deletes the retained local branch");
  assert.equal(git(remote, ["for-each-ref", "--format=%(refname:short)", "refs/heads/" + fifth.branch]), "", "explicit retry deletes the retained remote branch");
  assert.equal(existsSync(path.join(project, ".azflow", "worktrees", "T-0005")), false);
  assert.equal(existsSync(leftoverReview), false, "retry removes task review reports");
  assert.equal(existsSync(leftoverWindow), false, "retry removes the matching review window");
  assert.equal(existsSync(freshStateTemp), false, "retry removes the now-stale atomic temp");
  assert.deepEqual(await Promise.all(fifthReviewReportPaths.map((report) => readFile(report, "utf8"))), fifthReviewReports, "already-merged cleanup preserves unpublished JSON and Markdown evidence");
  must(["review-post", "T-0005", "--round", "1"]);
  must(["cleanup", "T-0005"]);
  assert.ok(fifthReviewReportPaths.every((report) => !existsSync(report)), "published reports become eligible for cleanup");
  must(["ship", "T-0005", "--verify-issue"]);

  // Uploads and review comments are automatic, not opt-in. This task proves a
  // commit and PR upload themselves, a review posts its fixed report by default,
  // free-form text is refused, and ship repairs a dropped comment before merge.
  must(["add", "Add promo helper", "--touch", "src/promo/**"]);
  const sixth = JSON.parse(must(["claim", "T-0006", "--issue", "14"], { AZFLOW_SHIM_ISSUE: "14" }).stdout) as {
    worktree: string;
    branch: string;
  };
  await mkdir(path.join(sixth.worktree, "src", "promo"), { recursive: true });
  await writeFile(
    path.join(sixth.worktree, "src", "promo", "promo.ts"),
    "export const promo = (value: string): string => value.toUpperCase();\n",
    "utf8",
  );
  git(sixth.worktree, ["add", "."]);
  const sixthCommit = JSON.parse(
    must(["commit", "T-0006", "--type", "feat", "--scope", "promo", "--subject", "add promo helper"]).stdout,
  ) as { headSha: string; pushed: boolean };
  assert.equal(sixthCommit.pushed, true, "the commit uploads its branch");
  const sixthHead = git(sixth.worktree, ["rev-parse", "HEAD"]);
  assert.equal(sixthCommit.headSha, sixthHead);
  assert.equal(
    git(remote, ["rev-parse", "refs/heads/" + sixth.branch]),
    sixthHead,
    "the remote already has the commit",
  );
  const explicitPush = JSON.parse(must(["push", "T-0006"]).stdout) as { headSha: string; pushed: boolean };
  assert.equal(explicitPush.pushed, true, "azflow push is an idempotent retry for a completed upload");
  assert.equal(explicitPush.headSha, sixthHead);

  const sixthReviewPath = path.join(work, "review-sixth.json");
  must(["config", "set", "requiredCleanReviews", "2"]);
  await writeFile(
    sixthReviewPath,
    JSON.stringify({
      ...reviewInput,
      headSha: sixthHead,
      reviewedFiles: ["src/promo/promo.ts"],
      reviewers: reviewInput.reviewers.map((reviewer) => ({
        ...reviewer,
        filesRead: ["src/promo/promo.ts", path.join(root, "plugins/delivery-loop/agents", reviewer.persona + ".md")],
      })),
    }, null, 2),
    "utf8",
  );
  must(["review-open", "T-0006", "--reviewer", "egm-goldfish"]);
  const sixthRound = JSON.parse(
    must(["review", "T-0006", "--input", sixthReviewPath, "--scan", "--reviewer", "reviewer-6", "--json"]).stdout,
  ) as { record: { score: number; round: number }; posted: boolean };
  assert.equal(sixthRound.record.round, 1);
  assert.equal(sixthRound.posted, true, "a review before its PR publishes the score on the issue");
  const commentsPath = env.AZFLOW_SHIM_PR_COMMENTS ?? "";
  const commentsFor = async (pr: number): Promise<{ body: string }[]> => {
    const stored = JSON.parse(await readFile(commentsPath, "utf8")) as Record<string, { body: string }[]>;
    return stored[String(pr)] ?? [];
  };
  assert.equal((await commentsFor(13)).length, 0, "no comment exists before the pull request");

  const sixthPr = JSON.parse(
    must(["pr", "T-0006"], { AZFLOW_SHIM_PR: "13" }).stdout,
  ) as { pr: number; commentPosted: boolean; commentError: string | null };
  assert.equal(sixthPr.pr, 13);
  assert.equal(sixthPr.commentPosted, true, "opening the pull request posts the review report");
  assert.equal(sixthPr.commentError, null);
  const afterPr = await commentsFor(13);
  assert.equal(afterPr.length, 1);
  assert.match(afterPr[0]?.body ?? "", /Autonomous Code Review Report \(Round 1\)/);
  must(["ready", "T-0006"]);

  // A second round at the same head carries the prior score and posts by
  // default, because the pull request now exists.
  const sixthSecondPath = path.join(work, "review-sixth-r2.json");
  await writeFile(
    sixthSecondPath,
    JSON.stringify(
      {
        ...reviewInput,
        headSha: sixthHead,
        round: 2,
        reviewedFiles: ["src/promo/promo.ts"],
        reviewers: reviewInput.reviewers.map((reviewer) => ({
          ...reviewer,
          filesRead: ["src/promo/promo.ts", path.join(root, "plugins/delivery-loop/agents", reviewer.persona + ".md")],
        })),
        previous: { score: sixthRound.record.score, resolved: [] },
      },
      null,
      2,
    ),
    "utf8",
  );
  must(["review-open", "T-0006", "--reviewer", "egm-goldfish"]);
  const sixthSecond = JSON.parse(
    must(["review", "T-0006", "--input", sixthSecondPath, "--scan", "--reviewer", "reviewer-7", "--json"]).stdout,
  ) as { posted: boolean; commentError: string | null };
  assert.equal(sixthSecond.posted, true, "a review on an open pull request posts by default");
  assert.equal(sixthSecond.commentError, null);
  const afterSecond = await commentsFor(13);
  assert.equal(afterSecond.length, 2);
  assert.match(afterSecond[1]?.body ?? "", /Autonomous Code Review Report \(Round 2\)/);

  // A missed post is repairable from the recorded report, and only the exact
  // template is accepted.
  must(["review-post", "T-0006", "--round", "1"]);
  assert.equal((await commentsFor(13)).length, 3, "review-post republishes the recorded round");
  const secondReportPath = path.join(project, ".azflow", "reviews", "T-0006-r2.md");
  const secondReport = await readFile(secondReportPath, "utf8");
  await writeFile(secondReportPath, secondReport + "\n" + privateBody, "utf8");
  assert.match(cli(["review-post", "T-0006", "--round", "2"]).stderr, /Publication blocked/);
  assert.equal((await commentsFor(13)).length, 3);
  await writeFile(secondReportPath, "LGTM\n", "utf8");
  const tampered = cli(["review-post", "T-0006", "--round", "2"]);
  assert.equal(tampered.status, 2, "a hand-written body cannot pass as the report template");
  assert.match(tampered.stderr, /does not match the required template/);
  await writeFile(secondReportPath, secondReport, "utf8");

  // The comment is a merge gate, not a convenience: a dry run reports the gap,
  // and a live ship re-posts the fixed report before merging.
  await writeFile(commentsPath, "{}\n", "utf8");
  const missingComment = cli(["ship", "T-0006", "--json", "--dry-run"], { AZFLOW_SHIM_HEAD_SHA: sixthHead });
  assert.equal(missingComment.status, 2, "a pull request without its review comment must not merge");
  assert.ok(
    (JSON.parse(missingComment.stdout) as { failed: string[] }).failed.includes("review-comment"),
    "the review-comment gate blocks the merge",
  );
  const repairedShip = must(["ship", "T-0006"], { AZFLOW_SHIM_HEAD_SHA: sixthHead });
  must(["ship", "T-0006", "--verify-issue"]);
  assert.match(repairedShip.stdout, /Merged and synced main/);
  const repaired = await commentsFor(13);
  assert.equal(repaired.length, 1, "ship reposted exactly one templated report");
  assert.match(repaired[0]?.body ?? "", /Autonomous Code Review Report \(Round 2\)/);

  const finalState = JSON.parse(await readFile(stateFile(project), "utf8")) as {
    tasks: {
      id: string;
      owner: string | null;
      stageReviews: Record<string, { reviewer: string; verdict: string; score: number }>;
    }[];
  };
  const firstTask = finalState.tasks.find((item) => item.id === "T-0001");
  assert.equal(firstTask?.owner, "primary", "claim records the implementer");
  assert.deepEqual(firstTask?.stageReviews, reviewedTask?.stageReviews, "merged delivery retains the scored review evidence used by acceptance");
  assert.equal(existsSync(path.join(project, ".azflow", "reviews", "T-0001-r1.json")), false, "merged delivery removes local review reports");

  // A machine-checkable goal reports its verification, and the CLI stays the
  // single place where the model writes it down.
  const goalStarted = must([
    "goal",
    "start",
    "Ship the feature",
    "--done-when",
    "file README.md exists",
    "--allow",
    "npm test",
    "--auto-budget",
  ]);
  assert.match(goalStarted.stdout, /ACTIVE GOAL: Ship the feature/);
  const goalVerified = must(["goal", "verify"]);
  assert.match(goalVerified.stdout, /\[pass\] file README\.md exists/);
  assert.match(goalVerified.stdout, /Satisfied: yes/);

  // Completing a goal while the ledger still holds open work is refused, so a
  // run cannot report a delivery it did not finish; --force is the escape for
  // work that belongs to a different objective.
  must(["add", "Loose ends", "--touch", "src/loose/**"]);
  const blockedComplete = cli(["goal", "complete"]);
  assert.notEqual(blockedComplete.status, 0, "complete is refused while a ledger task is open");
  assert.match(blockedComplete.stderr, /still holds open work/);
  const forcedComplete = must(["goal", "complete", "--force", "--summary", "Shipping the rest elsewhere"]);
  assert.match(forcedComplete.stdout, /Forced with \d+ open task\(s\)/);
  const reopenedGoal = must(["goal", "reopen"]);
  assert.match(reopenedGoal.stdout, /Goal reopened from 'complete'/);
  const reopenAgain = cli(["goal", "reopen"]);
  assert.notEqual(reopenAgain.status, 0, "an active goal is not reopened twice");
  assert.match(reopenAgain.stderr, /already active/);

  // The doctor's continuity gate names the disagreement instead of passing
  // quietly; an active task with no live lease is the pass that never finished.
  const ledgerNow = JSON.parse(await readFile(stateFile(project), "utf8")) as {
    tasks: { id: string; status: string; lease: unknown }[];
  };
  const loose = ledgerNow.tasks.find((entry) => entry.id === "T-0007");
  assert.ok(loose !== undefined, "the loose task is in the ledger");
  loose.status = "active";
  loose.lease = null;
  await writeFile(stateFile(project), JSON.stringify(ledgerNow, null, 2) + "\n", "utf8");
  const doctor = cli(["doctor", "--json"]);
  const report = JSON.parse(doctor.stdout) as { checks: { gate: string; pass: boolean; detail: string }[] };
  const continuity = report.checks.find((check) => check.gate === "continuity");
  assert.ok(continuity !== undefined, "doctor reports a continuity gate");
  assert.equal(continuity?.pass, false, "an interrupted task is reported as drift");
  assert.match(continuity?.detail ?? "", /interrupted-task/);
  must(["goal", "abandon", "--reason", "open work remains"]);
  assert.equal(existsSync(path.join(project, ".azflow", "goal.json")), true, "terminal goal stays while tasks remain open");
  const abandonedGoalLock = path.join(project, ".azflow", "goal.lock");
  assert.equal(existsSync(abandonedGoalLock), false, "goal mutation releases its lock");
  const closedLoose = JSON.parse(await readFile(stateFile(project), "utf8")) as {
    tasks: { id: string; status: string }[];
  };
  const closedLooseTask = closedLoose.tasks.find((entry) => entry.id === "T-0007");
  assert.ok(closedLooseTask !== undefined);
  for (const task of closedLoose.tasks) {
    if (task.status !== "merged" && task.status !== "merged-issue-open") task.status = "abandoned";
  }
  await writeFile(stateFile(project), JSON.stringify(closedLoose, null, 2) + "\n", "utf8");
  must(["goal", "reopen"]);
  const completedGoal = must(["goal", "complete", "--summary", "All work is terminal"]);
  assert.match(completedGoal.stdout, /Goal file and lock removed/);
  assert.equal(existsSync(path.join(project, ".azflow", "goal.json")), false, "completed goal file is removed");
  assert.equal(existsSync(abandonedGoalLock), false, "completed goal leaves no lock directory");
  must(["goal", "start", "Discard this objective", "--done-when", "file README.md exists"]);
  const goalTemp = path.join(project, ".azflow", "goal.json.abcdef123456.tmp");
  await writeFile(goalTemp, "partial\n", "utf8");
  const abandoned = must(["goal", "abandon", "--reason", "No longer needed"]);
  assert.match(abandoned.stdout, /Goal file and lock removed/);
  assert.equal(existsSync(path.join(project, ".azflow", "goal.json")), false, "abandoned goal file is removed");
  assert.equal(existsSync(goalTemp), false, "abandon removes an atomic goal temp under its lock");
  assert.equal(existsSync(abandonedGoalLock), false, "abandon leaves no goal lock directory");

  // `azflow config` validates every key it accepts, so a bad patch is refused
  // instead of stored as a value the loop cannot use.
  assert.match(must(["config", "set", "maxParallel", "5"]).stdout, /Config maxParallel updated/);
  const storedConfig = JSON.parse(must(["config", "show", "--json"]).stdout) as { maxParallel: number };
  assert.equal(storedConfig.maxParallel, 5);
  const badKey = cli(["config", "set", "base", "develop"]);
  assert.notEqual(badKey.status, 0, "the base branch is not editable through config");
  assert.match(badKey.stderr, /not editable/);
  assert.match(must(["config", "keys"]).stdout, /reviewThreshold/);

  must(["config", "set", "requiredCleanReviews", "1"]);
  const acceptanceTask = JSON.parse(must(["add", "Checkout acceptance", "--touch", "src/acceptance/**"]).stdout) as { id: string };
  const acceptancePlan = {
    criteria: [{ name: "checkout result", command: 'node -e "process.exit(require(\'./src/acceptance/result.cjs\') === true ? 0 : 1)"' }],
    version: { decision: "not-needed", reason: "Fixture-only change has no package release." },
    tag: { decision: "not-needed", reason: "Fixture-only change has no release tag." },
  };
  const acceptancePlanPath = path.join(work, "checkout-acceptance.json");
  await writeFile(acceptancePlanPath, JSON.stringify(acceptancePlan), "utf8");
  must(["acceptance-plan", acceptanceTask.id, "--input", acceptancePlanPath]);
  const acceptanceClaim = JSON.parse(must(["claim", acceptanceTask.id, "--issue", "116"]).stdout) as { worktree: string };
  const acceptanceFile = "src/acceptance/result.cjs";
  await mkdir(path.join(acceptanceClaim.worktree, "src", "acceptance"), { recursive: true });
  await writeFile(path.join(acceptanceClaim.worktree, acceptanceFile), "module.exports = false;\n", "utf8");
  git(acceptanceClaim.worktree, ["add", "--", acceptanceFile]);
  must(["commit", acceptanceTask.id, "--type", "feat", "--scope", "acceptance", "--subject", "add checkout result"]);
  const acceptanceHead = git(acceptanceClaim.worktree, ["rev-parse", "HEAD"]);
  async function reviewAcceptance(id: string, head: string, reviewer: string): Promise<void> {
    const input = path.join(work, id + "-acceptance-review.json");
    await writeFile(input, JSON.stringify({
      ...reviewInput,
      headSha: head,
      reviewedFiles: [acceptanceFile],
      reviewers: reviewInput.reviewers.map((reviewer) => ({
        ...reviewer,
        filesRead: [acceptanceFile, path.join(root, "plugins/delivery-loop/agents", reviewer.persona + ".md")],
      })),
    }), "utf8");
    must(["review-open", id, "--reviewer", "egm-goldfish"]);
    must(["review", id, "--input", input, "--reviewer", reviewer, "--scan"]);
  }
  await reviewAcceptance(acceptanceTask.id, acceptanceHead, "checkout-reviewer");
  must(["pr", acceptanceTask.id], { AZFLOW_SHIM_PR: "101" });
  must(["ready", acceptanceTask.id]);
  must(["ship", acceptanceTask.id]);
  const mergedAcceptanceHead = git(project, ["rev-parse", "HEAD"]);
  assert.equal(mergedAcceptanceHead, acceptanceHead);
  const issueStatePath = env.AZFLOW_SHIM_ISSUE_STATE + "-116";
  assert.equal(existsSync(issueStatePath), false, "merge must leave the acceptance issue open");

  interface AcceptanceTaskState {
    id: string;
    status: string;
    issue: number | null;
    branch: string | null;
    worktree: string | null;
    follows?: string;
    followUp?: string;
    acceptancePlan: typeof acceptancePlan;
    acceptance?: { passed: boolean; headSha: string; checks: { name: string; passed: boolean; evidence: string }[] };
    acceptancePublished?: boolean;
  }
  async function acceptanceState(): Promise<AcceptanceTaskState[]> {
    const state = JSON.parse(await readFile(stateFile(project), "utf8")) as { tasks: AcceptanceTaskState[] };
    return state.tasks;
  }
  const acceptanceComments = async (): Promise<{ body: string }[]> => {
    const stored = JSON.parse(await readFile(commentsPath, "utf8")) as Record<string, { body: string }[]>;
    return stored["issue-116"] ?? [];
  };
  const logBeforeAcceptance = await readFile(env.AZFLOW_SHIM_LOG ?? "", "utf8");
  const commentBlocked = cli(["ship", acceptanceTask.id, "--verify-issue"], { AZFLOW_SHIM_ISSUE_COMMENT_FAIL: "1" });
  assert.equal(commentBlocked.status, 1, commentBlocked.stderr + commentBlocked.stdout);
  assert.match(commentBlocked.stderr, /simulated issue comment failure/);
  const failedTasks = await acceptanceState();
  const failedOriginal = failedTasks.find((task) => task.id === acceptanceTask.id)!;
  assert.equal(failedOriginal.status, "merged-issue-open");
  assert.equal(failedOriginal.acceptance?.passed, false);
  assert.equal(failedOriginal.acceptance?.headSha, mergedAcceptanceHead);
  assert.equal(failedOriginal.acceptance?.checks[0]?.name, "checkout result");
  assert.equal(failedOriginal.acceptance?.checks[0]?.passed, false);
  assert.match(failedOriginal.acceptance?.checks[0]?.evidence ?? "", /=> exit 1/);
  assert.equal(failedOriginal.acceptancePublished, false);
  const commentsBeforeFailure = await acceptanceComments();
  assert.equal(commentsBeforeFailure.filter((comment) => comment.body.includes("Post-merge acceptance:")).length, 0);
  const followUp = failedTasks.find((task) => task.id === failedOriginal.followUp)!;
  assert.ok(followUp, "failure creates a repair task even when public posting fails");
  assert.equal(followUp.status, "planned");
  assert.equal(followUp.issue, 116);
  assert.equal(followUp.follows, acceptanceTask.id);
  assert.deepEqual(followUp.acceptancePlan, acceptancePlan, "repair retains the original acceptance criteria");
  const publishedFailure = cli(["ship", acceptanceTask.id, "--verify-issue"]);
  assert.equal(publishedFailure.status, 2, publishedFailure.stderr + publishedFailure.stdout);
  const publishedTasks = await acceptanceState();
  assert.equal(publishedTasks.find((task) => task.id === acceptanceTask.id)?.acceptancePublished, true);
  assert.deepEqual(publishedTasks.find((task) => task.id === acceptanceTask.id)?.acceptance, failedOriginal.acceptance);
  assert.equal(publishedTasks.filter((task) => task.follows === acceptanceTask.id).length, 1, "retry must not duplicate repair tasks");
  const failureReports = (await acceptanceComments()).filter((comment) => comment.body.includes("Post-merge acceptance:"));
  assert.equal(failureReports.length, 1);
  assert.match(failureReports[0]!.body, /Post-merge acceptance: FAIL/);
  assert.match(failureReports[0]!.body, /Reviewed PR score: 5\.00\/5\.00/);
  assert.match(failureReports[0]!.body, new RegExp(mergedAcceptanceHead));
  assert.match(must(["next", followUp.id]).stdout, new RegExp("azflow claim " + followUp.id));
  const followUpClaim = JSON.parse(must(["claim", followUp.id]).stdout) as { worktree: string };
  assert.equal(git(followUpClaim.worktree, ["rev-parse", "HEAD"]), mergedAcceptanceHead, "repair starts from the fetched merged base");
  assert.equal((await readFile(path.join(followUpClaim.worktree, acceptanceFile), "utf8")).trim(), "module.exports = false;");
  await writeFile(path.join(followUpClaim.worktree, acceptanceFile), "module.exports = true;\n", "utf8");
  git(followUpClaim.worktree, ["add", "--", acceptanceFile]);
  must(["commit", followUp.id, "--type", "fix", "--scope", "acceptance", "--subject", "repair checkout result"]);
  const followUpHead = git(followUpClaim.worktree, ["rev-parse", "HEAD"]);
  await reviewAcceptance(followUp.id, followUpHead, "checkout-repair-reviewer");
  must(["pr", followUp.id], { AZFLOW_SHIM_PR: "102" });
  const followUpBody = await readFile(env.AZFLOW_SHIM_PR_BODY ?? "", "utf8");
  assert.match(followUpBody, /Refs #116/);
  assert.doesNotMatch(followUpBody, /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#116\b/i);
  must(["ready", followUp.id]);
  must(["ship", followUp.id]);
  const mergedFollowUpHead = git(project, ["rev-parse", "HEAD"]);
  assert.equal(mergedFollowUpHead, followUpHead);
  assert.equal((await acceptanceState()).find((task) => task.id === acceptanceTask.id)?.status, "merged-issue-open");
  assert.equal(existsSync(issueStatePath) ? await readFile(issueStatePath, "utf8") : "OPEN", "OPEN", "repair merge alone must not close the issue");
  const passingCommentBlocked = cli(["ship", followUp.id, "--verify-issue"], { AZFLOW_SHIM_ISSUE_COMMENT_FAIL: "1" });
  assert.equal(passingCommentBlocked.status, 1, passingCommentBlocked.stderr + passingCommentBlocked.stdout);
  assert.match(passingCommentBlocked.stderr, /simulated issue comment failure/);
  const passingTask = (await acceptanceState()).find((task) => task.id === followUp.id)!;
  assert.equal(passingTask.status, "merged-issue-open");
  assert.equal(passingTask.acceptance?.passed, true);
  assert.equal(passingTask.acceptance?.headSha, mergedFollowUpHead);
  assert.equal(passingTask.acceptance?.checks[0]?.name, "checkout result");
  assert.equal(passingTask.acceptance?.checks[0]?.passed, true);
  assert.match(passingTask.acceptance?.checks[0]?.evidence ?? "", /=> exit 0/);
  assert.equal(passingTask.acceptancePublished, false);
  const closeBlocked = cli(["ship", followUp.id, "--verify-issue"], { AZFLOW_SHIM_ISSUE_CLOSE_FAIL: "1" });
  assert.equal(closeBlocked.status, 1, closeBlocked.stderr + closeBlocked.stdout);
  assert.match(closeBlocked.stderr, /simulated issue close failure/);
  const closeBlockedTasks = await acceptanceState();
  assert.equal(closeBlockedTasks.find((task) => task.id === followUp.id)?.acceptancePublished, true);
  assert.equal(closeBlockedTasks.find((task) => task.id === followUp.id)?.status, "merged-issue-open");
  assert.equal(closeBlockedTasks.find((task) => task.id === acceptanceTask.id)?.status, "merged-issue-open");
  assert.equal(existsSync(issueStatePath) ? await readFile(issueStatePath, "utf8") : "OPEN", "OPEN");
  const acceptanceReports = (await acceptanceComments()).filter((comment) => comment.body.includes("Post-merge acceptance:"));
  assert.equal(acceptanceReports.length, 2);
  assert.match(acceptanceReports[1]!.body, /Post-merge acceptance: PASS/);
  assert.match(acceptanceReports[1]!.body, /Reviewed PR score: 5\.00\/5\.00/);
  assert.match(acceptanceReports[1]!.body, new RegExp(mergedFollowUpHead));
  must(["ship", followUp.id, "--verify-issue"]);
  const acceptedTasks = await acceptanceState();
  for (const id of [acceptanceTask.id, followUp.id]) {
    const accepted = acceptedTasks.find((task) => task.id === id)!;
    assert.equal(accepted.status, "merged", id + " finishes only after the original criteria pass");
    assert.equal(accepted.branch, null);
    assert.equal(accepted.worktree, null);
  }
  assert.equal(await readFile(issueStatePath, "utf8"), "CLOSED");
  assert.deepEqual((await acceptanceComments()).filter((comment) => comment.body.includes("Post-merge acceptance:")), acceptanceReports, "recovery must not duplicate scored acceptance reports");
  const logAfterAcceptance = await readFile(env.AZFLOW_SHIM_LOG ?? "", "utf8");
  assert.equal(logAfterAcceptance.split(/\r?\n/).filter((line) => line.startsWith("issue create ")).length, logBeforeAcceptance.split(/\r?\n/).filter((line) => line.startsWith("issue create ")).length, "repair must reuse the same issue");
  assert.equal(acceptedTasks.filter((task) => task.follows === acceptanceTask.id).length, 1);

  console.log("cli.test.ts: all assertions passed");
}

main().catch((error: unknown) => {
  process.stderr.write((error instanceof Error ? error.stack ?? error.message : String(error)) + "\n");
  process.exitCode = 1;
});
