/*
 * Host-neutral SessionStart briefing for the delivery loop.
 *
 * A long run outlives one context window. When the session starts or resumes,
 * the goal file on disk is the authoritative record of the objective, its
 * done-when criteria, the progress made, and the next step. Injecting that
 * compass at session start means a compacted or freshly opened context picks up
 * the goal from disk instead of from memory, so the run keeps moving even when
 * Codex's Goal mode is off.
 *
 * It holds no I/O: no stdin, no stdout, no child process, no filesystem, and no
 * `process` access. The goal, the ledger, the worktree directory names, and the
 * clock all arrive as parameters, and the answer is the context text or null.
 * The Codex hook shell keeps the stdin read, the `SessionStart` check, the
 * filesystem and `git` probes that produce those values, and the stdout
 * envelope. The compass and the ledger briefings come from the pure helpers in
 * `plugins/delivery-loop/scripts`, so the wording has one implementation.
 *
 * The hook is inert unless a goal file with status `active` resolves, or the
 * ledger still holds an open task: an active goal gets the compass without the
 * nudge to complete, because the goal file already states whether work remains.
 */

import { goalCompass } from '../../plugins/delivery-loop/scripts/goal.ts';
import type { GoalState } from '../../plugins/delivery-loop/scripts/goal.ts';
import { continuityBriefing } from '../../plugins/delivery-loop/scripts/continuity.ts';
import { deliveryBriefing } from '../../plugins/delivery-loop/scripts/next-action.ts';
import type { FlowState } from '../../plugins/delivery-loop/scripts/state.ts';

/** Everything the briefing needs, already read from disk by the caller. */
export interface SessionBriefingInput {
  /** The goal file, or null when the project has none. */
  readonly goal: GoalState | null;
  /** The delivery ledger, or null when the project has none. */
  readonly flow: FlowState | null;
  /** Directory names present under `.azflow/worktrees`, when known. */
  readonly worktreeDirectories: readonly string[];
  /** The clock the lease and drift checks compare against. */
  readonly now: number;
}

/**
 * The `SessionStart` context, or null when there is nothing to inject. Blocks
 * are joined with a blank line, and the goal block comes first.
 */
export function sessionBriefing(input: SessionBriefingInput): string | null {
  const { goal, flow, now } = input;
  const resume = goal === null ? "" : goal.nextStep !== "" ? goal.nextStep : goal.checkpoint?.step ?? "";
  const active = goal !== null && goal.status === "active";
  // A stale lease or an orphan worktree is real drift even mid-run, so an
  // active goal still gets the briefing; only the nudge to complete is left
  // out, because the compass already states whether open work remains.
  const brief = continuityBriefing(
    {
      goalStatus: goal?.status ?? null,
      tasks: flow?.tasks ?? [],
      worktreeDirectories: input.worktreeDirectories,
    },
    now,
    active ? "" : resume,
    { exclude: active ? ["goal-active-work-done"] : [] },
  );
  const delivery = active ? null : deliveryBriefing(flow?.tasks ?? [], flow?.config.requiredCleanReviews ?? 5);

  const blocks: string[] = [];
  if (active && goal !== null) {
    blocks.push(
      [
        "<azflow-goal-run>",
        "An AZFLOW goal run is active in this repository and persists across turns.",
        "Continue toward it without waiting to be re-asked; the goal file is .azflow/goal.json.",
        "",
        goalCompass(goal, flow),
        "",
        "Do the next step now. Record each real step with `azflow goal note`; only run",
        "`azflow goal complete` when every done-when criterion is verified true in the",
        "current repository and ledger.",
        "The run also repairs itself within bounds: a transient failure is retried, a",
        "review just under 4.80 is re-fixed, and a spent budget is extended while work",
        "is still moving. A machine-checkable done-when set completes the goal on its own.",
        "</azflow-goal-run>",
      ].join("\n"),
    );
  }
  if (brief !== null) blocks.push(brief);
  if (delivery !== null) blocks.push(delivery);
  if (blocks.length === 0) return null;
  return blocks.join("\n\n");
}
