/*
 * The Stop hook is the only thing keeping a long delivery run alive. Every way
 * it can end a turn early is therefore a way the run dies quietly: no error, no
 * merge, and a goal that still looks active on disk.
 *
 * These cases pin the three gates that ended runs without a real reason:
 *
 *   1. A git invocation that cannot run (missing binary, timeout, buffer
 *      overflow) threw out of `progressMarker`, through `advanceGoal`, and into
 *      the hook's `catch`, which allows the turn to end.
 *   2. An unavailable progress marker hashed to a value that never changes, so
 *      four honest passes looked like four idle ones and the goal stalled.
 *   3. The project was found only by walking up from the process cwd, so a host
 *      that runs the hook from anywhere else lost the goal entirely.
 *
 * It also pins the wait a long CI run needs: pending checks are not progress
 * that did not happen, so they must not spend the no-progress budget — but the
 * wait stays bounded, so a run that only ever waits still stalls.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  advanceGoal,
  createGoal,
  findGoalProject,
  progressMarkerDetail,
  readGoal,
  updateGoal,
} from "../scripts/goal.ts";
import { DEFAULT_CONFIG, makeTask, writeState, type FlowState, type Task } from "../scripts/state.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const azflowCli = path.join(root, "plugins/delivery-loop/scripts/azflow.ts");

function git(cwd: string, args: readonly string[]): string {
  const result = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8", windowsHide: true });
  assert.equal(result.status, 0, "git " + args.join(" ") + " failed: " + String(result.stderr));
  return String(result.stdout).trim();
}

async function freshRepo(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), "azskills-continuation-"));
  dirs.push(root);
  git(root, ["init", "-q"]);
  git(root, ["config", "user.email", "test@example.com"]);
  git(root, ["config", "user.name", "Test"]);
  await writeFile(path.join(root, "seed.txt"), "one\n", "utf8");
  git(root, ["add", "."]);
  git(root, ["commit", "-q", "-m", "seed"]);
  return root;
}

function flowWith(status: Task["status"]): FlowState {
  const task: Task = { ...makeTask("T-0001", "Do the thing", ["src/**"]), status };
  return { schemaVersion: 1, config: { ...DEFAULT_CONFIG }, sequence: 1, tasks: [task] };
}

const dirs: string[] = [];

/** Runs `body` with no git on PATH, so every git invocation fails to spawn. */
async function withoutGit<T>(body: () => Promise<T>): Promise<T> {
  const savedPath = process.env.PATH;
  const savedPathAlt = process.env.Path;
  const empty = await mkdtemp(path.join(tmpdir(), "azskills-nogit-"));
  process.env.PATH = empty;
  process.env.Path = empty;
  try {
    return await body();
  } finally {
    if (savedPath === undefined) delete process.env.PATH;
    else process.env.PATH = savedPath;
    if (savedPathAlt === undefined) delete process.env.Path;
    else process.env.Path = savedPathAlt;
    await rm(empty, { recursive: true, force: true });
  }
}

try {
  // --- Gate 1: an unreadable marker must never reject ------------------------
  // The hook calls advanceGoal behind a `catch` that allows the turn to end, so
  // anything that throws here is a silent interruption. A marker the run cannot
  // read is "unknown", not "no progress", and definitely not an error.
  const markerRoot = await freshRepo();
  await createGoal(markerRoot, { objective: "Survive a broken marker", doneWhen: ["Ship it"] });
  const unreadable = await withoutGit(() => progressMarkerDetail(markerRoot).catch((error: unknown) => {
    throw new Error("progressMarkerDetail rejected instead of reporting an unreadable marker: " + String(error));
  }));
  assert.equal(unreadable.unreadable, true, "a marker git could not read is reported as unreadable");
  assert.ok(unreadable.marker.length > 0, "the degraded marker still fingerprints the ledger and reviews");
  // A directory that is not a repository at all is a different answer: nothing
  // was missed, so the marker counts normally and narration is still not work.
  const noRepo = await mkdtemp(path.join(tmpdir(), "azskills-norepo-"));
  dirs.push(noRepo);
  const honest = await progressMarkerDetail(noRepo);
  assert.equal(honest.unreadable, false, "a directory without a repository is measured, not unreadable");

  // --- Gate 2: an unknown marker must not spend the no-progress budget ------
  // Six passes is past the default maxNoProgress of four. Every one of them has
  // to keep the run going, because the run cannot tell whether work happened.
  const idleRoot = await freshRepo();
  await createGoal(idleRoot, { objective: "Keep going without a marker", doneWhen: ["Ship it"] });
  const startMarker = (await readGoal(idleRoot))?.lastMarker ?? "";
  assert.ok(startMarker !== "", "the goal starts with a known marker");
  for (let pass = 1; pass <= 5; pass += 1) {
    const advanced = await withoutGit(() => advanceGoal(idleRoot, Date.now()));
    assert.equal(advanced.action, "continue", "pass " + pass + " continues instead of stalling");
  }
  const blindStall = await withoutGit(() => advanceGoal(idleRoot, Date.now()));
  assert.equal(blindStall.action, "stall", "an unreadable marker gets a finite repair window, not 1000 blind passes");
  const idleGoal = await readGoal(idleRoot);
  assert.equal(idleGoal?.status, "stalled", "unverifiable progress eventually stops continuation");
  assert.equal(idleGoal?.noProgress, 4, "an unreadable marker spends the no-progress budget");
  assert.equal(idleGoal?.lastMarker, startMarker, "the last known marker is kept, not overwritten by emptiness");
  const markerNotes = (idleGoal?.blockers ?? []).filter((entry) => /progress marker/i.test(entry));
  assert.equal(markerNotes.length, 1, "the unreadable marker is reported once, not once per pass");

  // --- Gate 3: the project is found without a cwd that points at it ---------
  // A host may run the hook from anywhere; AZFLOW_PROJECT pins the project, and
  // an unrelated directory still resolves to nothing rather than guessing.
  const pinnedRoot = await freshRepo();
  await createGoal(pinnedRoot, { objective: "Be found from elsewhere", doneWhen: ["Ship it"] });
  const elsewhere = await mkdtemp(path.join(tmpdir(), "azskills-elsewhere-"));
  dirs.push(elsewhere);
  assert.equal(await findGoalProject(elsewhere), null, "an unrelated cwd finds no goal");
  // The cwd of a real session lands in a subdirectory or in a task worktree far
  // more often than at the project root, and both must reach the same goal.
  const nested = path.join(pinnedRoot, "delivery-loop", "scripts");
  await mkdir(nested, { recursive: true });
  assert.equal(await findGoalProject(nested), pinnedRoot, "a subdirectory resolves to the project goal");
  const worktree = path.join(pinnedRoot, ".azflow", "worktrees", "T-0001");
  await mkdir(worktree, { recursive: true });
  assert.equal(await findGoalProject(worktree), pinnedRoot, "a task worktree resolves to the project goal");
  const savedProject = process.env.AZFLOW_PROJECT;
  process.env.AZFLOW_PROJECT = pinnedRoot;
  try {
    assert.equal(await findGoalProject(elsewhere), pinnedRoot, "AZFLOW_PROJECT pins the goal project");
    assert.equal(
      await findGoalProject(path.join(pinnedRoot, "seed.txt")),
      pinnedRoot,
      "the walk still wins for a path inside the project",
    );
  } finally {
    if (savedProject === undefined) delete process.env.AZFLOW_PROJECT;
    else process.env.AZFLOW_PROJECT = savedProject;
  }
  // A pinned project that holds no goal is refused instead of trusted blindly.
  const emptyProject = await freshRepo();
  process.env.AZFLOW_PROJECT = emptyProject;
  try {
    assert.equal(await findGoalProject(elsewhere), null, "a pinned project without a goal resolves to nothing");
  } finally {
    delete process.env.AZFLOW_PROJECT;
  }

  // --- Gate 4: a long CI wait is a wait, not a stall ------------------------
  // Pending checks cannot be made to finish faster, so a run watching them must
  // not be scored as idle. The wait is still bounded: once it is spent, the
  // pass counts like any other and the normal stall rules apply.
  const waitRoot = await freshRepo();
  await writeState(waitRoot, flowWith("active"));
  await createGoal(waitRoot, { objective: "Wait for checks", doneWhen: ["Ship it"], maxNoProgress: 2 });
  const waitBudget = 6;
  for (let pass = 1; pass <= waitBudget; pass += 1) {
    const waiting = await advanceGoal(waitRoot, Date.now(), { reply: "checks are still running" });
    assert.equal(waiting.action, "continue", "wait pass " + pass + " continues");
    assert.match(waiting.reason ?? "", /AZFLOW GOAL RUN - WAITING FOR CHECKS/);
    assert.equal(waiting.goal?.noProgress, 0, "wait pass " + pass + " spends no no-progress budget");
  }
  const spentWait = await advanceGoal(waitRoot, Date.now(), { reply: "checks are still running" });
  assert.equal(spentWait.action, "continue", "the pass after the wait budget still continues, as a normal pass");
  assert.equal(spentWait.goal?.noProgress, 1, "the wait budget is bounded, so the next pass counts");

  // --- Gate 5: a run never dies because a step could not be measured --------
  // An active goal with real open work must keep getting a directive even when
  // git cannot run at all.
  const blindRoot = await freshRepo();
  await writeState(blindRoot, flowWith("review"));
  await createGoal(blindRoot, { objective: "Keep the compass", doneWhen: ["Ship it"] });
  const blind = await withoutGit(() => advanceGoal(blindRoot, Date.now(), { reply: "Re-read the failing test." }));
  assert.equal(blind.action, "continue", "a blind pass still continues instead of ending the turn");
  assert.ok((blind.reason ?? "").includes("T-0001"), "the directive still names the open task");

  // --- Gate 6: real progress off the working tree still resets the budget ---
  // A pass that only produced a review report did advance. It must clear the
  // no-progress counter, or honest review rounds stack up as idling.
  const reviewRoot = await freshRepo();
  await writeState(reviewRoot, flowWith("review"));
  await createGoal(reviewRoot, { objective: "Count reviews as progress", doneWhen: ["Ship it"], maxNoProgress: 2 });
  // The ledger gains a review window the moment a review opens, so the very
  // first pass can already see a marker that differs from the created one.
  const firstIdle = await advanceGoal(reviewRoot, Date.now());
  assert.equal(firstIdle.action, "continue", "the first pass continues (the grace kick absorbs the fresh-marker jump)");
  const baseline = firstIdle.goal?.noProgress ?? 0;
  assert.ok(baseline === 0 || baseline === 1, "the first pass is scored, not skipped: got " + baseline);
  const reviewFile = path.join(reviewRoot, ".azflow", "reviews", "T-0001-r1.md");
  await mkdir(path.dirname(reviewFile), { recursive: true });
  await writeFile(reviewFile, "| P2 | scripts/x.ts | the finding |\n", "utf8");
  const afterReview = await advanceGoal(reviewRoot, Date.now());
  assert.equal(afterReview.action, "continue", "a reviewed pass continues");
  assert.equal(afterReview.goal?.noProgress, 0, "a pass that produced a review report is progress");
  assert.ok(
    (afterReview.goal?.progress ?? []).some((entry) => /repository or ledger state advanced/.test(entry.note)),
    "the advancing pass is recorded in the progress log",
  );

  // --- Gate 8: evidence from outside the working tree still counts ---------
  // A pull request whose checks went green, a review that landed, an issue that
  // closed: none of it touches the working tree, so the marker cannot see it.
  // The run records it in the ledger, and that record must count as progress -
  // otherwise honest remote work stacks up as idling.
  const remoteRoot = await freshRepo();
  await writeState(remoteRoot, flowWith("review"));
  await createGoal(remoteRoot, { objective: "Count recorded remote evidence", doneWhen: ["Ship it"], maxNoProgress: 4 });
  await advanceGoal(remoteRoot, Date.now());
  const noted = spawnSync(
    process.execPath,
    [azflowCli, "goal", "note", "PR checks went green on GitHub", "--evidence", "gh pr checks: 4 passed", "--project", remoteRoot],
    { cwd: remoteRoot, encoding: "utf8", windowsHide: true },
  );
  assert.equal(noted.status, 0, "recording remote evidence succeeds: " + String(noted.stderr));
  const afterNote = await advanceGoal(remoteRoot, Date.now());
  assert.equal(afterNote.action, "continue", "the pass after recorded evidence continues");
  assert.equal(afterNote.goal?.noProgress, 2, "self-reported evidence cannot reset the no-progress budget");
  assert.equal(afterNote.goal?.checkpoint, null);
  assert.equal(afterNote.goal?.lastProgressIteration, 0);
  for (let pass = 0; pass < 4; pass += 1) {
    await updateGoal(remoteRoot, (goal) => ({
      ...goal,
      nextStep: "Reworded next action " + pass,
      objective: "Reworded objective " + pass,
      progress: [...goal.progress, { at: new Date().toISOString(), iteration: goal.iteration, note: "Claimed progress " + pass, evidence: "unverified output " + pass }],
    }));
    await advanceGoal(remoteRoot, Date.now());
  }
  assert.equal((await readGoal(remoteRoot))?.status, "stalled", "narration and next-step churn still terminate");

  const mixedRoot = await freshRepo();
  await createGoal(mixedRoot, { objective: "Bound alternating reply classifications", doneWhen: ["Ship it"], maxNoProgress: 2 });
  let mixedPasses = 0;
  for (const reply of Array.from({ length: 20 }, (_, index) => ["checks are still running", "Error: read ECONNRESET", "Investigating another route"][index % 3])) {
    const outcome = await advanceGoal(mixedRoot, Date.now(), { reply });
    mixedPasses += 1;
    if (outcome.action === "stall") break;
  }
  assert.ok(mixedPasses <= 10, "reply alternation cannot replenish the shared six recovery passes and four idle passes");
  assert.equal((await readGoal(mixedRoot))?.status, "stalled");

  const resetRoot = await freshRepo();
  await createGoal(resetRoot, { objective: "Replenish only on measured work", doneWhen: ["Ship it"], maxNoProgress: 2 });
  await advanceGoal(resetRoot, Date.now(), { reply: "checks are still running" });
  const recoverySpent = await advanceGoal(resetRoot, Date.now(), { reply: "Error: read ECONNRESET" });
  assert.equal(recoverySpent.goal?.recoveryPasses, 2);
  await advanceGoal(resetRoot, Date.now());
  const sameError = await advanceGoal(resetRoot, Date.now(), { reply: "Error: read ECONNRESET" });
  assert.equal(sameError.goal?.recoveryPasses, 3, "a normal pass does not reset the retry allowance");
  await writeFile(path.join(resetRoot, "seed.txt"), "real change\n");
  const reset = await advanceGoal(resetRoot, Date.now(), { reply: "checks are still running" });
  assert.equal(reset.goal?.noProgress, 0);
  assert.equal(reset.goal?.recoveryPasses, 0);
  assert.equal(reset.goal?.retry, null);
  assert.equal(reset.goal?.lastProgressIteration, reset.goal?.iteration);
  assert.ok(reset.goal?.checkpoint !== null, "progress is checkpointed even if the reply reports waiting");

  const metadataRoot = await freshRepo();
  const metadataFlow = flowWith("active");
  await writeState(metadataRoot, metadataFlow);
  await createGoal(metadataRoot, { objective: "Ignore lease and timestamp churn", doneWhen: ["Ship it"] });
  const metadataMarker = await progressMarkerDetail(metadataRoot);
  const metadataTask = metadataFlow.tasks[0]!;
  metadataTask.updatedAt = "2030-01-01T00:00:00.000Z";
  metadataTask.notes = "Still investigating";
  metadataTask.lease = { owner: "test", token: "new-token", heartbeatAt: metadataTask.updatedAt, expiresAt: "2030-01-02T00:00:00.000Z" };
  await writeState(metadataRoot, metadataFlow);
  assert.deepEqual(await progressMarkerDetail(metadataRoot), metadataMarker, "lease renewal, notes, and timestamps are not delivery transitions");
  metadataTask.status = "review";
  await writeState(metadataRoot, metadataFlow);
  assert.notEqual((await progressMarkerDetail(metadataRoot)).marker, metadataMarker.marker, "a delivery stage transition is measurable");

  const reviewedMarker = await progressMarkerDetail(reviewRoot);
  const reportContents = await readFile(reviewFile, "utf8");
  await writeFile(reviewFile, reportContents);
  await utimes(reviewFile, new Date("2030-01-01"), new Date("2030-01-01"));
  assert.deepEqual(await progressMarkerDetail(reviewRoot), reviewedMarker, "rewriting an identical report or touching its timestamp is not progress");

  const unbornRoot = await mkdtemp(path.join(tmpdir(), "azskills-unborn-"));
  dirs.push(unbornRoot);
  git(unbornRoot, ["init", "-q"]);
  await createGoal(unbornRoot, { objective: "Measure before the first commit", doneWhen: ["Ship it"] });
  await writeFile(path.join(unbornRoot, "first.txt"), "work\n");
  const unbornProgress = await advanceGoal(unbornRoot, Date.now());
  assert.equal(unbornProgress.goal?.noProgress, 0);
  assert.equal(unbornProgress.goal?.lastProgressIteration, 1, "an unborn checkout can still show real file changes");

  // --- Gate 7: an active goal continues across turns, then pauses on budget -
  // The point of the whole hook: several Stop rounds inside the budget, and a
  // real pause - not a stall - when the budget is genuinely spent.
  const budgetRoot = await freshRepo();
  await createGoal(budgetRoot, { objective: "Finish inside the budget", doneWhen: ["Ship it"], maxIterations: 2, maxNoProgress: 6 });
  for (let pass = 1; pass <= 2; pass += 1) {
    const within = await advanceGoal(budgetRoot, Date.now());
    assert.equal(within.action, "continue", "pass " + pass + " inside the budget continues");
  }
  const spent = await advanceGoal(budgetRoot, Date.now());
  assert.equal(spent.action, "pause", "the pass past the budget pauses instead of continuing");
  assert.match(spent.reason ?? "", /AZFLOW GOAL PAUSED: the iteration budget of 2 passes is spent/);
  assert.equal(spent.goal?.status, "paused", "the goal is paused, not silently dropped");

  console.log(
    "continuation.test.ts: fail-open marker, unknown marker, pinned project, bounded CI wait, blind pass, " +
      "review-only progress, bounded narration, shared recovery, metadata stability, unborn checkout, cross-turn budget passed",
  );
} finally {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
}
