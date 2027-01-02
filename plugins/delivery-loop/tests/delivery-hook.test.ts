import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_CONFIG } from "../scripts/state.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const promptHook = path.join(root, "plugins/codex-plugin/hooks/delivery-prompt.ts");
const sessionHook = path.join(root, "plugins/codex-plugin/hooks/delivery-session.ts");
const stopHook = path.join(root, "plugins/codex-plugin/hooks/delivery-stop.ts");
const guardHook = path.join(root, "plugins/codex-plugin/hooks/delivery-guard.ts");
const azflowCli = path.join(root, "plugins/delivery-loop/scripts/azflow.ts");
const state = await mkdtemp(path.join(tmpdir(), "azskills-delivery-hook-"));
const transcript = path.join(state, "session.jsonl");
// The dead-loop restart is scoped to a delivery project, so the guarded runs
// need a directory that carries the azflow ledger; plain directories must not
// be restarted at all.
const project = path.join(state, "project");
await mkdir(path.join(project, ".azflow"), { recursive: true });
await writeFile(path.join(project, ".azflow", "state.json"), "{}\n", "utf8");

// A valid ledger with one reviewed task and no pull request yet: the task-level
// continuation must resume it, while a manual ledger, a planned-only ledger,
// and the explicit escape must all let the turn end.
const deliveryProject = path.join(state, "delivery-project");
const deliveryTask = {
  id: "T-0001",
  title: "Ship the delivery loop",
  status: "review",
  touch: ["plugins/delivery-loop/**"],
  dependsOn: [],
  issue: 42,
  branch: "issue/t-0001",
  worktree: path.join(deliveryProject, ".azflow", "worktrees", "T-0001"),
  pr: null,
  owner: "agent",
  lease: null,
  review: {
    headSha: "abc123",
    round: 1,
    score: 5,
    engine: "egm",
    cleanStreak: 5,
    verdict: "PASS",
    at: "2026-01-01T00:00:00.000Z",
  },
  stageReviews: {},
  acceptancePlan: { criteria: [{ name: "original outcome", command: "node --version" }], version: { decision: "not-needed", reason: "test fixture" }, tag: { decision: "not-needed", reason: "test fixture" } },
  notes: "",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

async function writeLedger(directory: string, config: Record<string, unknown>, tasks: readonly unknown[]): Promise<void> {
  await mkdir(path.join(directory, ".azflow"), { recursive: true });
  await writeFile(
    path.join(directory, ".azflow", "state.json"),
    JSON.stringify(
      { schemaVersion: 1, config: { ...DEFAULT_CONFIG, ...config }, sequence: tasks.length, tasks },
      null,
      2,
    ) + "\n",
    "utf8",
  );
}

await writeLedger(deliveryProject, {}, [deliveryTask]);
const manualProject = path.join(state, "manual-project");
await writeLedger(manualProject, { autonomy: "manual" }, [deliveryTask]);
const plannedProject = path.join(state, "planned-project");
await writeLedger(plannedProject, {}, [{ ...deliveryTask, status: "planned", issue: null, branch: null, worktree: null, review: null }]);
const prompt = "Repair the delivery loop without losing the user's original request.";

interface EventInput {
  readonly hook_event_name: string;
  readonly session_id: string;
  readonly turn_id: string;
  readonly stop_hook_active?: boolean;
  readonly prompt?: string;
  readonly last_assistant_message?: unknown;
  readonly transcript_path?: string;
  readonly tool_name?: string;
  readonly tool_input?: unknown;
}

function run(hook: string, event: EventInput): string {
  return runIn(root, hook, event);
}

function runIn(cwd: string, hook: string, event: EventInput, extraEnv: Record<string, string> = {}): string {
  const result = spawnSync(process.execPath, [hook], {
    cwd,
    encoding: "utf8",
    input: JSON.stringify(event),
    timeout: 30000,
    env: { ...process.env, PLUGIN_DATA: state, ...extraEnv },
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function stopIn(
  cwd: string,
  event: Omit<EventInput, "hook_event_name" | "session_id"> & { session_id?: string },
  extraEnv: Record<string, string> = {},
): { decision?: string; reason?: string } {
  const output = runIn(cwd, stopHook, {
    hook_event_name: "Stop",
    session_id: event.session_id ?? "session-a",
    ...event,
  }, extraEnv);
  return output === "" ? {} : (JSON.parse(output) as { decision?: string; reason?: string });
}

function stop(event: Omit<EventInput, "hook_event_name" | "session_id"> & { session_id?: string }): { decision?: string; reason?: string } {
  return stopIn(project, event);
}

try {
  // The prompt hook records the request for a later restart and, before the
  // first assistant message, injects the standing reasoning-leak rule once.
  const promptOut = run(promptHook, {
    hook_event_name: "UserPromptSubmit",
    session_id: "session-a",
    turn_id: "turn-a",
    prompt,
  });
  const promptParsed = JSON.parse(promptOut) as {
    continue?: boolean;
    hookSpecificOutput?: { hookEventName?: string; additionalContext?: string };
  };
  assert.equal(promptParsed.continue, true, "the prompt hook continues the turn");
  assert.equal(promptParsed.hookSpecificOutput?.hookEventName, "UserPromptSubmit");
  assert.match(
    promptParsed.hookSpecificOutput?.additionalContext ?? "",
    /^OUTPUT HYGIENE:/,
    "the standing reasoning-leak rule is injected before the first message",
  );

  const repeated = "A long answer that is clearly not making progress. ".repeat(8);
  const first = stop({ turn_id: "turn-a", last_assistant_message: repeated });
  assert.equal(first.decision, undefined);
  const second = stop({ turn_id: "turn-a", last_assistant_message: repeated });
  assert.equal(second.decision, undefined);
  const third = stop({ turn_id: "turn-a", last_assistant_message: repeated });
  assert.equal(third.decision, "block");
  assert.match(third.reason ?? "", /DEAD LOOP DETECTED/);
  assert.match(third.reason ?? "", /BEGIN RESENT PROMPT/);
  assert.match(third.reason ?? "", /Repair the delivery loop/);

  const capped = stop({ turn_id: "turn-a", last_assistant_message: repeated });
  assert.equal(capped.decision, "block", "the second restart is allowed");
  const cappedAgain = stop({ turn_id: "turn-a", last_assistant_message: repeated });
  assert.equal(cappedAgain.decision, undefined, "restart cap prevents an endless guard loop");

  // A prompt recorded for another turn must not be quoted as this turn's
  // prompt, so turn-b submits its own request before it is guarded.
  run(promptHook, {
    hook_event_name: "UserPromptSubmit",
    session_id: "session-a",
    turn_id: "turn-b",
    prompt: "Second turn: explain the blank reply correction.",
  });

  // One blank reply is recorded but allowed; the second proves the turn is stuck
  // and restarts it with the stored prompt.
  const blank = stop({ turn_id: "turn-b", last_assistant_message: "\u200B\n\t" });
  assert.equal(blank.decision, undefined, "a single blank reply is not a loop");
  const blankAgain = stop({ turn_id: "turn-b", last_assistant_message: "" });
  assert.equal(blankAgain.decision, "block", "a repeated blank reply is a dead loop");
  assert.match(blankAgain.reason ?? "", /DEAD LOOP DETECTED/);
  assert.match(blankAgain.reason ?? "", /blank final reply/);
  assert.match(blankAgain.reason ?? "", /Second turn: explain the blank reply correction\./);
  assert.doesNotMatch(blankAgain.reason ?? "", /Repair the delivery loop/, "another turn's prompt is not quoted");
  assert.match(blankAgain.reason ?? "", /BEGIN RESENT PROMPT[\s\S]*END RESENT PROMPT/, "the prompt block is complete");

  const loopLines = Array.from({ length: 4 }, () => JSON.stringify({
    type: "response_item",
    payload: {
      type: "function_call",
      name: "bash",
      arguments: JSON.stringify({ command: "git status" }),
      internal_chat_message_metadata_passthrough: { turn_id: "turn-c" },
    },
  })).join("\n") + "\n";
  await writeFile(transcript, loopLines, "utf8");
  const tool = stop({ turn_id: "turn-c", transcript_path: transcript, last_assistant_message: "Working" });
  assert.equal(tool.decision, "block");
  assert.match(tool.reason ?? "", /DEAD LOOP DETECTED/);

  // With no recorded prompt (the plugin was installed mid-session), a restart
  // still recovers the request from the transcript instead of quoting nothing.
  const fallbackFile = path.join(state, "fallback.jsonl");
  await writeFile(
    fallbackFile,
    JSON.stringify({
      type: "event_msg",
      payload: {
        type: "item_completed",
        item: { type: "UserMessage", content: [{ type: "text", text: "Recover the failing build from the transcript." }] },
      },
    }) + "\n",
    "utf8",
  );
  const fallbackText = "Fallback reply that only the transcript can explain. ".repeat(4);
  const fallbackStop = () =>
    stop({ turn_id: "turn-d", session_id: "session-d", transcript_path: fallbackFile, last_assistant_message: fallbackText });
  assert.equal(fallbackStop().decision, undefined);
  assert.equal(fallbackStop().decision, undefined);
  const fallback = fallbackStop();
  assert.equal(fallback.decision, "block");
  assert.match(fallback.reason ?? "", /Recover the failing build from the transcript\./);
  assert.match(fallback.reason ?? "", /BEGIN RESENT PROMPT[\s\S]*END RESENT PROMPT/);

  // Records from an earlier turn must not be folded into the current one: the
  // first three calls sit before the newest prompt, and the fourth after it is
  // only one current-turn call.
  const callLine = (command: string): string => JSON.stringify({
    type: "response_item",
    payload: { type: "function_call", name: "bash", arguments: JSON.stringify({ command }) },
  });
  const userLine = (text: string): string =>
    JSON.stringify({
      type: "event_msg",
      payload: { type: "item_completed", item: { type: "UserMessage", content: [{ type: "text", text }] } },
    });
  const scopedFile = path.join(state, "scoped.jsonl");
  await writeFile(
    scopedFile,
    [
      userLine("First request"),
      callLine("git log --oneline -1"),
      callLine("git diff --stat"),
      callLine("git log --oneline -1"),
      userLine("Second request"),
      callLine("git status --short"),
    ].join("\n") + "\n",
    "utf8",
  );
  const scoped = stop({ turn_id: "", session_id: "session-e", transcript_path: scopedFile, last_assistant_message: "Working" });
  assert.equal(scoped.decision, undefined, "calls from an earlier turn do not count toward the current turn");

  const scopedLoopFile = path.join(state, "scoped-loop.jsonl");
  await writeFile(
    scopedLoopFile,
    [
      userLine("First request"),
      callLine("git log --oneline -1"),
      callLine("git diff --stat"),
      userLine("Second request"),
      callLine("git status --short"),
      callLine("git status --short"),
      callLine("git status --short"),
      callLine("git status --short"),
    ].join("\n") + "\n",
    "utf8",
  );
  const scopedLoop = stop({ turn_id: "", session_id: "session-f", transcript_path: scopedLoopFile, last_assistant_message: "Working" });
  assert.equal(scopedLoop.decision, "block", "four calls after the newest prompt are still a loop");

  // The placeholder ledger in this project is not a valid delivery state, so a
  // clean stop still ends the turn instead of inventing work from it.
  const noGoal = stop({ turn_id: "turn-g", session_id: "session-g", last_assistant_message: "A clean, finished reply." });
  assert.equal(noGoal.decision, undefined, "without an active goal the turn is allowed to end");

  // A plain delivery task has no goal file. Its reviewed branch with no pull
  // request is half-delivered, so the Stop hook resumes it once with the exact
  // next command and the closing reference the pull request must carry.
  const delivery = stopIn(deliveryProject, {
    turn_id: "delivery-turn-1",
    session_id: "delivery-session",
    last_assistant_message: "The review passed, so I think that is everything.",
  });
  assert.equal(delivery.decision, "block", "an open delivery task holds the turn open");
  assert.match(delivery.reason ?? "", /AZFLOW DELIVERY INCOMPLETE/);
  assert.match(delivery.reason ?? "", /azflow pr T-0001/);
  assert.match(delivery.reason ?? "", /Refs #42/);

  // The continuation is one per turn: the Stop hook is already re-entering, so
  // a second pass must not start another round.
  const deliveryRetry = stopIn(deliveryProject, {
    turn_id: "delivery-turn-1",
    session_id: "delivery-session",
    stop_hook_active: true,
    last_assistant_message: "Continuing the delivery loop.",
  });
  assert.equal(deliveryRetry.decision, undefined, "stop_hook_active lets the continued turn finish");

  // Manual autonomy asks before each irreversible step, so it must not be
  // dragged back into the loop; a planned task was never started and is not
  // resumed either.
  const manual = stopIn(manualProject, {
    turn_id: "manual-turn-1",
    session_id: "manual-session",
    last_assistant_message: "Pausing for approval.",
  });
  assert.equal(manual.decision, undefined, "manual autonomy is not resumed automatically");
  const planned = stopIn(plannedProject, {
    turn_id: "planned-turn-1",
    session_id: "planned-session",
    last_assistant_message: "Ready to start when asked.",
  });
  assert.equal(planned.decision, undefined, "a planned task is not started by the Stop hook");

  // A deliberate stop remains possible.
  const escaped = stopIn(
    deliveryProject,
    {
      turn_id: "escape-turn-1",
      session_id: "escape-session",
      last_assistant_message: "Stopping deliberately.",
    },
    { AZFLOW_ALLOW_STOP: "1" },
  );
  assert.equal(escaped.decision, undefined, "AZFLOW_ALLOW_STOP ends the turn");

  // SessionStart re-grounds the open task from the ledger, so a fresh context
  // sees the same next step instead of starting unrelated work.
  const deliveryRestored = JSON.parse(
    runIn(deliveryProject, sessionHook, { hook_event_name: "SessionStart", session_id: "fresh-delivery", turn_id: "" }),
  ) as { hookSpecificOutput?: { additionalContext?: string } };
  assert.match(deliveryRestored.hookSpecificOutput?.additionalContext ?? "", /<azflow-delivery>/);
  assert.match(deliveryRestored.hookSpecificOutput?.additionalContext ?? "", /azflow pr T-0001/);

  // Outside a delivery project there is nothing for a restart to repair: three
  // identical replies are ordinary work, not a dead loop, and voiding the turn
  // there would cut a long task short.
  const plainProject = path.join(state, "plain-project");
  await mkdir(plainProject);
  const plainRepeated = "The same paragraph, read three times on purpose. ";
  for (let round = 0; round < 3; round += 1) {
    const plain = runIn(plainProject, stopHook, {
      hook_event_name: "Stop",
      session_id: "session-plain",
      turn_id: "turn-plain",
      last_assistant_message: plainRepeated,
    });
    assert.equal(plain, "", "plain directories never restart the turn");
  }

  // An active goal keeps the turn alive: the Stop hook re-injects the compass
  // from disk so a compacted context is re-grounded, which is the stamina the
  // loop needs even when Goal mode is off.
  const goalProject = await mkdtemp(path.join(tmpdir(), "azskills-goal-hook-"));
  try {
    const started = spawnSync(process.execPath, [azflowCli, "goal", "start", "Drive the migration", "--done-when", "Ledger migrates", "--project", goalProject], {
      cwd: root,
      encoding: "utf8",
    });
    assert.equal(started.status, 0, started.stderr);

    const sessionStart = { hook_event_name: "SessionStart", session_id: "fresh-session", turn_id: "" };
    const restored = JSON.parse(runIn(goalProject, sessionHook, sessionStart));
    assert.equal(restored.hookSpecificOutput.hookEventName, "SessionStart");
    assert.match(restored.hookSpecificOutput.additionalContext, /Drive the migration/);
    assert.match(restored.hookSpecificOutput.additionalContext, /Ledger migrates/);

    const driven = runIn(goalProject, stopHook, {
      hook_event_name: "Stop",
      session_id: "goal-session",
      turn_id: "goal-turn-1",
      last_assistant_message: "I think that is everything.",
    });
    const parsed = JSON.parse(driven) as { decision?: string; reason?: string };
    assert.equal(parsed.decision, "block", "an active goal holds the turn open");
    assert.match(parsed.reason ?? "", /AZFLOW GOAL RUN - CONTINUE/);
    assert.match(parsed.reason ?? "", /Drive the migration/);
    assert.match(parsed.reason ?? "", /Next step:/);

    const cli = (...args: string[]) => spawnSync(process.execPath, [azflowCli, "goal", ...args], { cwd: goalProject, encoding: "utf8" });
    assert.equal(cli("note", "Narration alone").status, 0);
    assert.match(cli("status").stdout, /no-progress 1 of 4/);
    assert.equal(cli("pause", "Awaiting approval").status, 0);
    assert.equal(cli("note", "Recording the reason while paused").status, 0);
    assert.match(cli("status").stdout, /Status: paused/);
    assert.equal(runIn(goalProject, sessionHook, sessionStart), "", "paused goals are not re-injected");
    assert.equal(cli("resume").status, 0);
    assert.match(cli("status").stdout, /Status: active.*no-progress 0 of 4/);

    await writeLedger(goalProject, {}, [{ ...deliveryTask, worktree: null }]);
    assert.equal(cli("start", "Bound a goal with open ledger work", "--done-when", "Regression verified", "--max-no-progress", "1", "--replace").status, 0);
    const escapedGoal = stopIn(goalProject, {
      session_id: "bounded-goal",
      turn_id: "bounded-goal-turn",
      last_assistant_message: "checks are still running",
    }, { AZFLOW_ALLOW_STOP: "1" });
    assert.equal(escapedGoal.decision, undefined, "the explicit escape also applies to an active goal");
    assert.match(cli("status").stdout, /pass 0 of/);
    for (const expected of [/AUTO-DIAGNOSIS/, /AZFLOW GOAL STALLED/]) {
      const bounded = stopIn(goalProject, {
        session_id: "bounded-goal",
        turn_id: "bounded-goal-turn",
        last_assistant_message: "I re-read the same unchanged files.",
      });
      assert.equal(bounded.decision, "block");
      assert.match(bounded.reason ?? "", expected);
    }
    for (const turnId of ["bounded-goal-turn", "later-turn"]) {
      const terminal = stopIn(goalProject, {
        session_id: "bounded-goal",
        turn_id: turnId,
        last_assistant_message: "I re-read the same unchanged files.",
      });
      assert.equal(terminal.decision, undefined, "neither repeated-reply restart nor ledger fallback may revive a stalled goal");
    }
    assert.equal(cli("resume").status, 0);
    assert.equal(cli("pause", "Needs a user decision").status, 0);
    assert.equal(stopIn(goalProject, {
      session_id: "bounded-goal",
      turn_id: "paused-goal-turn",
      last_assistant_message: "Paused with open work.",
    }).decision, undefined, "open ledger work does not override a paused goal");
    await writeLedger(goalProject, {}, []);

    const completed = spawnSync(process.execPath, [azflowCli, "goal", "complete", "--summary", "done", "--project", goalProject], {
      cwd: root,
      encoding: "utf8",
    });
    assert.equal(completed.status, 0, completed.stderr);

    const afterComplete = runIn(goalProject, stopHook, {
      hook_event_name: "Stop",
      session_id: "goal-session",
      turn_id: "goal-turn-2",
      last_assistant_message: "The goal is complete.",
    });
    assert.equal(afterComplete, "", "a completed goal lets the turn end");
  } finally {
    await rm(goalProject, { recursive: true, force: true });
  }

  // The guard auto-approves repeated reads, tests, and bounded task-branch
  // pushes, while all deletions retain the host's explicit approval prompt,
  // while a base push, a force push, a tag push, or a merge still goes through
  // the deny rules and is never let through by the allowlist.
  const allowProject = await mkdtemp(path.join(tmpdir(), "azskills-goal-allow-"));
  try {
    await mkdir(path.join(allowProject, ".azflow"), { recursive: true });
    await writeFile(path.join(allowProject, ".azflow", "state.json"), JSON.stringify({ config: { base: "main" } }), "utf8");
    await writeFile(
      path.join(allowProject, ".azflow", "goal.json"),
      JSON.stringify({ allowedCommands: ["npm run custom"] }),
      "utf8",
    );
    const guard = (command: string, workdir?: string): { permissionDecision?: string } => {
      const output = runIn(allowProject, guardHook, {
        hook_event_name: "PreToolUse",
        session_id: "allow-session",
        turn_id: "allow-turn",
        tool_name: "bash",
        tool_input: { command, workdir },
      });
      if (output === "") return {};
      const parsed = JSON.parse(output) as { hookSpecificOutput?: { permissionDecision?: string } };
      return parsed.hookSpecificOutput ?? {};
    };
    for (const approved of [
      "git log --oneline -5",
      "npm run typecheck",
      "npm run custom",
      "git push -u origin issue/t-0001",
      "cd task-worktree && git push -u origin issue/t-0001",
    ]) {
      assert.equal(guard(approved).permissionDecision, "allow", approved + " is auto-approved");
    }
    for (const refused of [
      "git push origin main",
      "git push --force origin issue/t-0001",
      "git push --tags origin",
      "git push --all origin",
      "git push origin --delete issue/t-0001",
      "git tag -d v1.2.3",
      "git worktree remove .azflow/worktrees/t-0001",
      "git stash drop",
      "rm -rf build",
      "rmdir /s /q build",
      "find . -name '*.tmp' -delete",
      "Remove-Item -Recurse -Force .azflow/worktrees/t-0001",
      "rm -rf ../outside",
      "rm -rf .git",
      "rg foo > out.txt",
      "rg --pre \"rm -rf build\" foo",
      // The one delete the loop refuses is a whole-volume target.
      "rm -rf /",
      "rm -rf ~",
      "Remove-Item -Recurse -Force C:\\",
      // A blank commit records nothing to review or resume from.
      "git commit --allow-empty -m shipped",
      "git commit -m \"\"",
      "git commit --message=",
    ]) {
      assert.notEqual(guard(refused).permissionDecision, "allow", refused + " is never auto-approved");
    }
    await symlink(state, path.join(allowProject, "external-link"), process.platform === "win32" ? "junction" : "dir");
    assert.equal(guard("Remove-Item -LiteralPath external-link/session.jsonl").permissionDecision, "deny");
    assert.equal(guard("Remove-Item -LiteralPath external-link/../session.jsonl").permissionDecision, "deny");
    assert.equal(guard("Remove-Item -LiteralPath session.jsonl", state).permissionDecision, "deny");
    assert.equal(guard("Remove-Item -LiteralPath local-probe.tmp").permissionDecision, undefined);
    // `git commit` is an allowlisted bounded write, but the deny rule still wins
    // on the protected base branch, so auto-approval can never bypass the guard.
    const baseProject = path.join(allowProject, "base-repo");
    await mkdir(baseProject, { recursive: true });
    spawnSync("git", ["init", "-b", "main"], { cwd: baseProject, encoding: "utf8", windowsHide: true });
    spawnSync(
      "git",
      ["-c", "user.email=test@example.com", "-c", "user.name=Test", "commit", "--allow-empty", "-m", "init"],
      { cwd: baseProject, encoding: "utf8", windowsHide: true },
    );
    await mkdir(path.join(baseProject, ".azflow"), { recursive: true });
    await writeFile(path.join(baseProject, ".azflow", "state.json"), JSON.stringify({ config: { base: "main" } }), "utf8");
    const onBase = runIn(baseProject, guardHook, {
      hook_event_name: "PreToolUse",
      session_id: "allow-session",
      turn_id: "allow-turn",
      tool_name: "bash",
      tool_input: { command: "git commit -m test" },
    });
    const baseDecision = onBase === ""
      ? undefined
      : (JSON.parse(onBase) as { hookSpecificOutput?: { permissionDecision?: string } }).hookSpecificOutput?.permissionDecision;
    assert.notEqual(baseDecision, "allow", "a base-branch commit is denied before the allowlist");
  } finally {
    await rm(allowProject, { recursive: true, force: true });
  }

  const reviewProject = path.join(state, "review-project");
  await mkdir(reviewProject);
  const reviewGit = (directory: string, arguments_: readonly string[]): string => {
    const result = spawnSync("git", ["-c", "user.email=test@example.com", "-c", "user.name=Test", ...arguments_], {
      cwd: directory, encoding: "utf8", windowsHide: true,
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  reviewGit(reviewProject, ["init", "-b", "main"]);
  reviewGit(reviewProject, ["commit", "--allow-empty", "-m", "init"]);
  const reviewWorktree = path.join(reviewProject, ".azflow", "worktrees", "T-0001");
  reviewGit(reviewProject, ["worktree", "add", "-b", "issue/review", reviewWorktree]);
  reviewGit(reviewWorktree, ["commit", "--allow-empty", "-m", "review target"]);
  const reviewHead = reviewGit(reviewWorktree, ["rev-parse", "HEAD"]);
  assert.notEqual(reviewHead, reviewGit(reviewProject, ["rev-parse", "HEAD"]));
  await writeLedger(reviewProject, {}, [{...deliveryTask, worktree: reviewWorktree}]);
  const reviewWindowPath = path.join(reviewProject, ".azflow", "review-window.json");
  const window = {taskId: deliveryTask.id, engine: "egm", headSha: reviewHead, expiresAt: new Date(Date.now() + 60_000).toISOString()};
  await writeFile(reviewWindowPath, JSON.stringify(window));
  const reviewerDecision = (directory: string): string | undefined => {
    const output = JSON.parse(runIn(directory, guardHook, {
      hook_event_name: "PreToolUse", session_id: "review-session", turn_id: "review-turn", tool_name: "spawn_agent",
    })) as {hookSpecificOutput?: {permissionDecision?: string}};
    return output.hookSpecificOutput?.permissionDecision;
  };
  assert.equal(reviewerDecision(reviewProject), undefined, "a root-hosted hook validates the task worktree head");
  assert.equal(reviewerDecision(reviewWorktree), undefined);
  reviewGit(reviewWorktree, ["commit", "--allow-empty", "-m", "changed target"]);
  assert.equal(reviewerDecision(reviewProject), "deny", "a moved task head invalidates the review window");
  await writeFile(reviewWindowPath, JSON.stringify({...window, taskId: "missing-task"}));
  assert.equal(reviewerDecision(reviewProject), "deny");
  await writeLedger(reviewProject, {}, [{...deliveryTask, worktree: path.join(reviewProject, "missing-worktree")}]);
  await writeFile(reviewWindowPath, JSON.stringify(window));
  assert.equal(reviewerDecision(reviewProject), "deny", "an unresolved worktree cannot authorize review");

  console.log("delivery-hook.test.ts: prompt recording, hygiene rule, dead-loop restart, blank loop restart, turn scoping, transcript detection, goal continuation, review worktree targeting, and allowlist auto-approval passed");
} finally {
  await rm(state, { recursive: true, force: true });
}
