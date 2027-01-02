#!/usr/bin/env node
/*
 * Pure classifier for the delivery-loop guard.
 *
 * It turns a shell command or a tool name into a deny reason without touching
 * the filesystem, so the decision can be unit tested on its own. The dispatch
 * wrapper `delivery-guard.ts` adds the project-scope and escape-hatch checks.
 */

import path from "node:path";

export interface BashContext {
  /** Current branch, or null when it cannot be determined. */
  readonly branch: string | null;
  /** Protected base branch, for example `main`. */
  readonly base: string;
  /**
   * Resolve the branch of a directory the command redirects git into with
   * `git -C <dir>` or a leading `cd <dir> &&`. Null means "not known". The
   * default only answers for the caller's own directory.
   */
  readonly branchFor?: (dir: string | null) => string | null;
  /** Current working directory and project root for deletion checks. */
  readonly cwd?: string;
  readonly project?: string;
}

export interface GuardOptions {
  readonly allowManualMerge?: boolean;
  readonly allowBaseWrites?: boolean;
  readonly allowGhCreate?: boolean;
  readonly allowManualPrComment?: boolean;
}

const SUBAGENT_TOOLS = new Set([
  "task",
  "agent",
  "spawn_agent",
  "spawn_subagent",
  "subagent",
  "delegate",
  "dispatch_agent",
]);

/**
 * Tool names that carry a shell command. Harnesses differ, so match the family
 * rather than one name; `bashCommand` already reads the common input keys.
 */
const SHELL_TOOLS = new Set([
  "bash",
  "shell",
  "local_shell",
  "exec_command",
  "run_command",
  "run_shell",
  "terminal",
  "powershell",
  "pwsh",
]);

/** Normalize a tool name to a bare lowercase identifier. */
export function normalizeTool(name: string): string {
  const lower = name.trim().toLowerCase().replace(/^mcp__[a-z0-9_]+__/, "");
  const dot = lower.lastIndexOf(".");
  return dot === -1 ? lower : lower.slice(dot + 1);
}

export function isSubagentTool(name: string): boolean {
  return SUBAGENT_TOOLS.has(normalizeTool(name));
}

export function isShellTool(name: string): boolean {
  return SHELL_TOOLS.has(normalizeTool(name));
}

/**
 * Splits a shell command into simple command segments, respecting quotes. The
 * guard needs this because a delivery turn pushes through `cd <worktree> && git
 * push` and `git -C <worktree> push`, and the branch that matters is the one the
 * redirected git call runs on, not the session's current directory.
 */
export function shellSegments(command: string): string[] {
  const segments: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  for (let index = 0; index < command.length; index += 1) {
    const char = command[index] ?? "";
    if (quote !== null) {
      current += char;
      if (char === "\\" && index + 1 < command.length && quote === '"') {
        index += 1;
        current += command[index] ?? "";
      } else if (char === quote) {
        quote = null;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }
    const next = command[index + 1] ?? "";
    const pair = (char === "&" && next === "&") || (char === "|" && next === "|");
    if (pair) {
      segments.push(current);
      current = "";
      index += 1;
      continue;
    }
    if (char === ";" || char === "|" || char === "\n" || char === "\r") {
      segments.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  segments.push(current);
  return segments;
}

/** Splits one segment into tokens, dropping the quotes that grouped them. */
export function shellTokens(segment: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  let started = false;
  for (let index = 0; index < segment.length; index += 1) {
    const char = segment[index] ?? "";
    if (quote !== null) {
      if (char === quote) quote = null;
      else current += char;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      started = true;
      continue;
    }
    if (char === " " || char === "\t" || char === "\n" || char === "\r") {
      if (started) {
        tokens.push(current);
        current = "";
        started = false;
      }
      continue;
    }
    current += char;
    started = true;
  }
  if (started) tokens.push(current);
  return tokens;
}

/** One git invocation extracted from a command, with its redirected directory. */
export interface GitCall {
  /** Directory the call was redirected into with `-C` or a leading `cd`. */
  readonly dir: string | null;
  /** Git subcommand, for example `push`. */
  readonly command: string;
  /** Arguments after the subcommand, flags included. */
  readonly args: string[];
}

/**
 * Finds every `git <subcommand>` in a command and the directory it runs in.
 * `git -C <dir> ...` and `cd <dir> && git ...` both redirect it, and both are
 * how the delivery loop reaches a task worktree, so the guard has to follow them
 * or it judges the wrong branch.
 */
export function gitCalls(command: string): GitCall[] {
  const calls: GitCall[] = [];
  let cdDir: string | null = null;
  for (const segment of shellSegments(command)) {
    const tokens = shellTokens(segment);
    const head = tokens[0] ?? "";
    if (head === "cd" || head === "pushd") {
      cdDir = tokens.slice(1).find((token) => !token.startsWith("-")) ?? null;
      continue;
    }
    if (head !== "git") continue;
    const rest = tokens.slice(1);
    let index = 0;
    let explicitDir: string | null = null;
    while (index < rest.length) {
      const token = rest[index] ?? "";
      if (token === "-C") {
        explicitDir = rest[index + 1] ?? null;
        index += 2;
        continue;
      }
      if (token.startsWith("-")) {
        index += 1;
        continue;
      }
      break;
    }
    const sub = rest[index];
    if (sub === undefined) continue;
    calls.push({ dir: explicitDir ?? cdDir, command: sub, args: rest.slice(index + 1) });
  }
  return calls;
}

/** Positional arguments of a git call, in order, with flags removed. */
function positionalArgs(args: readonly string[]): string[] {
  return args.filter((token) => token !== "" && !token.startsWith("-"));
}

/**
 * Heads that remove files or directories. A delete is never auto-approved:
 * each one needs explicit approval, and `catastrophicDeleteReason` refuses any
 * target that cannot be bounded to an explicit path inside the project.
 */
const DELETE_HEADS: ReadonlySet<string> = new Set([
  "rm", "rmdir", "del", "rd", "erase", "unlink", "remove-item", "ri", "del-item",
]);

/** Git subcommands that are a delete on their own. */
const DELETE_SUBCOMMANDS: ReadonlySet<string> = new Set(["rm", "clean"]);

/** Git subcommands that delete only when one of the delete flags is present. */
const DELETE_FLAG_SUBCOMMANDS: ReadonlySet<string> = new Set(["branch", "tag", "push"]);

/** Git subcommands that delete only for a named action. */
const DELETE_ACTION_SUBCOMMANDS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ["worktree", new Set(["remove", "prune"])],
  ["stash", new Set(["drop", "clear"])],
  ["remote", new Set(["prune"])],
]);

const DELETE_FLAGS: ReadonlySet<string> = new Set(["-d", "-D", "--delete"]);

function isGitDelete(call: GitCall): boolean {
  if (DELETE_SUBCOMMANDS.has(call.command)) return true;
  if (DELETE_FLAG_SUBCOMMANDS.has(call.command)) return call.args.some((arg) => DELETE_FLAGS.has(arg));
  const actions = DELETE_ACTION_SUBCOMMANDS.get(call.command);
  if (actions === undefined) return false;
  const action = call.args.find((arg) => arg !== "" && !arg.startsWith("-")) ?? "";
  return actions.has(action);
}

/**
 * True when the segment removes something. A run deletes build output, scratch
 * worktrees, stale branches, and temporary files as part of ordinary work, so a
 * delete is approved instead of prompting; `isSafeBuiltinCommand` still rejects
 * it because its flag set answers "is this a read", which is a different
 * question. The dispatcher checks this before the safe-command set so a delete
 * flag can never veto an approved delete.
 */
export function isDeleteCommand(segment: string): boolean {
  const tokens = shellTokens(segment);
  const head = (tokens[0] ?? "").toLowerCase();
  if (head === "") return false;
  if (DELETE_HEADS.has(head)) return true;
  if (head === "find") return tokens.includes("-delete");
  if (head !== "git") return false;
  return gitCalls(segment).some(isGitDelete);
}

/** True when a `-m`/`--message` argument carries no text. */
function blankMessage(args: readonly string[]): boolean {
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? "";
    if (arg === "-m" || arg === "--message") {
      const next = args[index + 1];
      if (next === undefined || next.trim() === "") return true;
      index += 1;
      continue;
    }
    if (arg.startsWith("--message=")) {
      if (arg.slice("--message=".length).trim() === "") return true;
      continue;
    }
    if (/^-[a-zA-Z]*m$/.test(arg)) {
      const next = args[index + 1];
      if (next === undefined || next.trim() === "") return true;
      index += 1;
    }
  }
  return false;
}

/**
 * Decide whether a command would record a blank commit: `--allow-empty`,
 * `--allow-empty-message`, or a message flag with no text. A blank commit
 * carries nothing for the review to score and nothing for the next pass to
 * resume from, so it is refused rather than auto-approved.
 */
export function blankCommitReason(command: string): string | null {
  for (const call of gitCalls(command)) {
    if (call.command !== "commit") continue;
    if (call.args.some((arg) => arg === "--allow-empty" || arg === "--allow-empty-message")) {
      return "Recording an empty commit is blocked: an empty commit has no change for the review to score. Commit real work, or record the step with 'azflow goal note'.";
    }
    if (blankMessage(call.args)) {
      return "Recording a commit with a blank message is blocked: a blank message hides what the stage changed. Pass a real --type/--scope/--subject through 'azflow commit'.";
    }
  }
  return null;
}

/**
 * Normalises a delete target so `/`, `/*`, `C:\\`, `~/`, and `$HOME/` all reduce
 * to the volume or profile they name.
 */
function normaliseTarget(raw: string): string {
  let target = raw.trim().toLowerCase().replace(/\\/g, "/");
  target = target.replace(/\/+$/, "");
  return target;
}

/** True when a target is a filesystem root or the user profile. */
function isRootTarget(raw: string): boolean {
  if (raw.trim() === "") return false;
  const target = normaliseTarget(raw);
  if (target === "") return true;
  if (/^[a-z]:$/.test(target)) return true;
  return target === "~" || target.startsWith("~/") || target === "$home" || target === "$env:userprofile" ||
    target === "$env:home" || target === "%userprofile%" || target === "%home%" ||
    target === "$env:windir" || target === "$env:systemroot" || target === "%windir%" ||
    target === "%systemroot%" || target === "$env:programdata" || target === "%programdata%" ||
    target === "$env:programfiles" || target === "$env:programfiles(x86)" || target === "%programfiles%";
}

/**
 * True when the command records durable work or publishes it: a Git commit or
 * push, or a GitHub issue, pull request, or merge. The temporary-file gate runs
 * only at these boundaries, so ordinary reads and tests never pay its cost.
 */
export function isDeliveryBoundary(command: string): boolean {
  for (const call of gitCalls(command)) {
    if (call.command === "commit" || call.command === "push" || call.command === "merge") return true;
  }
  for (const segment of shellSegments(command)) {
    const tokens = shellTokens(segment);
    const head = tokens[0] ?? "";
    const gh = head === "gh" ? tokens : head.endsWith("gh.exe") || head.endsWith("gh.cmd") ? tokens.slice(1) : null;
    if (gh === null) continue;
    const action = gh.find((token) => token === "issue" || token === "pr");
    if (action === undefined) continue;
    if (gh.includes("create") || gh.includes("merge") || gh.includes("edit") || gh.includes("comment") || gh.includes("close")) return true;
  }
  return false;
}

export interface DeletionContext {
  readonly cwd: string;
  readonly project: string;
  readonly verifyTarget?: (root: string, target: string) => boolean;
}

function isWindowsPath(value: string): boolean {
  return /^[a-z]:[\\/]/i.test(value) || value.includes("\\");
}

function resolveTarget(base: string, target: string): string {
  return isWindowsPath(base) || isWindowsPath(target)
    ? path.win32.resolve(base, target).replace(/\\/g, "/").toLowerCase()
    : path.resolve(base, target);
}

function isInside(root: string, target: string): boolean {
  const windows = isWindowsPath(root);
  const relative = windows ? path.win32.relative(root, target) : path.relative(root, target);
  return relative !== "" && relative !== ".." && !relative.startsWith(".." + (windows ? "\\" : path.sep)) && !(windows ? path.win32.isAbsolute(relative) : path.isAbsolute(relative));
}

function isProtectedSystemPath(raw: string): boolean {
  const target = normaliseTarget(raw);
  if (isRootTarget(raw) || target.startsWith("//")) return true;
  if (/^\/(?:etc|usr|var|boot|sys|proc|dev|root|home)(?:\/|$)/.test(target)) return true;
  if (/^[a-z]:\/(?:windows|program files(?: \(x86\))?|programdata|users)(?:\/|$)/.test(target)) return true;
  if (/^(?:\$|%|~)/.test(target) || /[*?\[\]]/.test(target)) return true;
  return false;
}

function isProtectedProjectPath(project: string, target: string): boolean {
  const windows = isWindowsPath(project);
  const relative = windows ? path.win32.relative(project, target) : path.relative(project, target);
  const segments = relative.split(/[\\/]+/).filter(Boolean).map((segment) => segment.toLowerCase());
  return segments.length === 0 || segments.some((segment) => segment === ".git" || segment === ".azflow");
}

/**
 * Decide whether a delete cannot be bounded to an explicit project path.
 * `rm -rf /`, `rm -rf ~`, `Remove-Item C:\\`, an empty or variable target, a
 * path outside the project, and `.git`/`.azflow` are all refused. Without a
 * usable context the check fails closed.
 */
export function catastrophicDeleteReason(command: string, context?: DeletionContext): string | null {
  let cwd = context?.cwd ?? "";
  const project = context?.project ?? "";
  for (const segment of shellSegments(command)) {
    const tokens = shellTokens(segment);
    const head = (tokens[0] ?? "").toLowerCase();
    if (head === "") continue;
    if (["cd", "pushd", "set-location"].includes(head)) {
      const target = tokens.find((token, index) => index > 0 && !token.startsWith("-"));
      cwd = target !== undefined && cwd !== "" && !isProtectedSystemPath(target) && !(context?.verifyTarget && target.split(/[\\/]/).includes("..")) ? resolveTarget(cwd, target) : "";
      continue;
    }
    const isDelete = DELETE_HEADS.has(head) || (head === "find" && tokens.includes("-delete"));
    if (!isDelete) continue;
    if (!DELETE_HEADS.has(head) && head !== "find") {
      return "This deletion command cannot be bounded to an explicit project path; operation blocked.";
    }
    if (head === "find") {
      const deleteIndex = tokens.indexOf("-delete");
      const expressionIndex = tokens.findIndex((token, index) => index > 0 && token.startsWith("-"));
      const rootTokens = tokens.slice(1, expressionIndex === -1 ? deleteIndex : expressionIndex);
      const findRoots = rootTokens.length === 0 ? ["."] : rootTokens;
      if (context !== undefined && (cwd === "" || project === "")) return "Deletion scope cannot be verified; operation blocked.";
      for (const target of findRoots) {
        if (isProtectedSystemPath(target)) return "Deletion target is a system, user, root, variable, or wildcard path; operation blocked.";
        if (context !== undefined) {
          const absolute = resolveTarget(cwd, target);
          const root = resolveTarget(project, project);
          if ((absolute !== root && !isInside(root, absolute)) || isProtectedProjectPath(root, absolute) && absolute !== root) return "Deletion target is outside the project or protected repository state; operation blocked.";
          if (context.verifyTarget && (target.split(/[\\/]/).includes("..") || !context.verifyTarget(root, absolute))) return "Deletion crosses a link or its filesystem boundary cannot be verified; operation blocked.";
        }
      }
      continue;
    }
    let afterSeparator = false;
    const targets = tokens.slice(1).filter((token) => {
      if (token === "--") {
        afterSeparator = true;
        return false;
      }
      return afterSeparator || !token.startsWith("-");
    });
    if (targets.length === 0) return "Deletion target is missing or ambiguous; operation blocked.";
    if (context !== undefined && (cwd === "" || project === "")) return "Deletion scope cannot be verified; operation blocked.";
    for (const target of targets) {
      if (target === "" || isProtectedSystemPath(target)) return "Deletion target is a system, user, root, variable, or wildcard path; operation blocked.";
      if (context !== undefined) {
        const absolute = resolveTarget(cwd, target);
        const root = resolveTarget(project, project);
        if (!isInside(root, absolute) || isProtectedProjectPath(root, absolute)) {
          return "Deletion target is outside the project or protected repository state; operation blocked.";
        }
        if (context.verifyTarget && (target.split(/[\\/]/).includes("..") || !context.verifyTarget(root, absolute))) return "Deletion crosses a link or its filesystem boundary cannot be verified; operation blocked.";
      }
    }
  }
  return null;
}

const BASE_ALIASES: readonly string[] = ["main", "master"];

/** True when a ref name is the protected base branch or one of its aliases. */
function isBaseRef(name: string, base: string): boolean {
  const clean = name.replace(/^\+/, "").replace(/^refs\/heads\//, "").replace(/^refs\/remotes\/[^/]+\//, "");
  return clean === base || BASE_ALIASES.includes(clean);
}

interface PushPlan {
  /** Directory the push runs in, or null for the caller's directory. */
  readonly dir: string | null;
  /** Explicit refspecs; empty means "push the current branch". */
  readonly refspecs: string[];
  /** True when the push deletes remote branches. */
  readonly deleting: boolean;
  /** True when the push rewrites history. */
  readonly force: boolean;
  /** True when the push moves more than the named branch. */
  readonly broad: boolean;
}

/** Reads a push's refspecs so the guard can tell an explicit branch from `HEAD`. */
export function pushPlans(command: string): PushPlan[] {
  const plans: PushPlan[] = [];
  for (const call of gitCalls(command)) {
    if (call.command !== "push") continue;
    const values = positionalArgs(call.args);
    const force = call.args.some(
      (arg) => arg === "-f" || arg === "--force" || arg === "--force-with-lease" || arg.startsWith("--force-with-lease="),
    );
    const broad = call.args.some((arg) =>
      ["--all", "--mirror", "--tags", "--follow-tags", "--prune"].includes(arg),
    );
    plans.push({
      dir: call.dir,
      refspecs: values.slice(1),
      deleting: call.args.includes("-d") || call.args.includes("--delete"),
      force,
      broad,
    });
  }
  return plans;
}

/**
 * Resolves each refspec to the remote branch it moves. `HEAD`, `@`, and an
 * empty source all mean "the branch I am on", so an explicit-refspec push and
 * a bare `git push` are judged the same way.
 */
function pushTargetRefs(plan: PushPlan, branch: string | null): (string | null)[] {
  return plan.refspecs.map((refspec) => {
    const [source = "", dest = ""] = refspec.split(":");
    const target = (dest === "" ? source : dest).replace(/^\+/, "");
    return target === "HEAD" || target === "@" || target === "" ? branch : target;
  });
}

/**
 * True when every push in the command is the loop's sanctioned remote
 * submission: one branch, no force, no delete, no `--all`/`--mirror`/`--tags`,
 * and no protected base ref. The deny rules run first, so this only decides
 * whether the approval prompt can be skipped; it never overrides a denial.
 */
export function isBoundedPush(command: string, context: BashContext): boolean {
  const plans = pushPlans(command);
  if (plans.length === 0) return false;
  const branchFor = context.branchFor ?? ((dir: string | null): string | null => (dir === null ? context.branch : null));
  return plans.every((plan) => {
    if (plan.deleting || plan.force || plan.broad || plan.refspecs.length > 1) return false;
    const branch = branchFor(plan.dir);
    const targets = pushTargetRefs(plan, branch);
    if (targets.some((target) => target === null)) return false;
    if (targets.some((target) => target !== null && (isBaseRef(target, context.base) || target.startsWith("refs/tags/") || target.startsWith("refs/pull/")))) {
      return false;
    }
    if (plan.refspecs.length > 0) return true;
    return branch !== null && branch !== context.base;
  });
}

/**
 * Decide whether a shell command violates the delivery workflow.
 * Returns a human-readable reason to deny, or null to allow.
 */
export function denyReasonForBash(
  command: string,
  context: BashContext,
  options: GuardOptions = {},
): string | null {
  const normalized = command.replace(/\s+/g, " ").trim();
  if (normalized === "") return null;

  const closesIssue = shellSegments(command).some((segment) => {
    const tokens = shellTokens(segment);
    const offset = tokens[0] === "&" ? 1 : 0;
    const executable = path.win32.basename(tokens[offset] ?? "").toLowerCase();
    if (executable !== "gh" && executable !== "gh.exe") return false;
    const args = tokens.slice(offset + 1);
    while (args[0]?.startsWith("-") && args[0] !== "--") {
      const flag = args.shift() ?? "";
      if (["--repo", "-R", "--hostname", "-H", "--config", "--help", "--version"].includes(flag) && args[0] !== undefined && !args[0].startsWith("-")) args.shift();
    }
    const commandArgs = args[0] === "--" ? args.slice(1) : args;
    if (commandArgs[0]?.toLowerCase() === "issue" && commandArgs[1]?.toLowerCase() === "close") return true;
    return args[0]?.toLowerCase() === "api"
      && args.some((argument) => /(?:^|\/)repos\/[^/]+\/[^/]+\/issues\/\d+(?:\?.*)?$/.test(argument))
      && args.some((argument) => /(?:^|=)state=closed$/i.test(argument) || /^--input(?:=|$)/.test(argument));
  });
  if (closesIssue) {
    return "Closing issues directly is blocked. Merge is not acceptance: use 'azflow ship <task> --verify-issue' on the tested base. Failed checks keep the issue open and schedule a follow-up PR. Local editing, tests and task-branch commits remain available.";
  }

  if (!options.allowManualMerge && /\bgh\s+pr\s+merge\b/.test(normalized)) {
    return "Manual 'gh pr merge' is blocked. Ship through 'azflow ship', which verifies review, score, CI, and mergeability before merging. Set AZFLOW_ALLOW_MANUAL_MERGE=1 to override.";
  }

  // A raw `gh pr create` / `gh issue create` skips the linked-issue sections the
  // ship gates verify, so the task ends up with a pull request that closes
  // nothing. `azflow claim` opens the issue and `azflow pr` builds the body.
  if (!options.allowGhCreate && /\bgh\s+(?:pr|issue)\s+create\b/.test(normalized)) {
    return "Creating a pull request or issue with 'gh ... create' is blocked inside an azflow project: 'azflow claim' opens the linked issue and 'azflow pr' builds the pull request body the ship gates verify. Set AZFLOW_ALLOW_GH_CREATE=1 to override.";
  }

  // Review comments are evidence the merge gates read back from the pull
  // request. Free-form text would bypass the fixed report template and let a
  // comment look like a review without the recorded round, head, verdict, and
  // score. `gh issue comment` and `gh pr view` stay available.
  if (!options.allowManualPrComment && /\bgh\s+pr\s+(?:comment|review)\b/.test(normalized)) {
    return "Manual 'gh pr comment'/'gh pr review' is blocked inside an azflow project: publish the deterministic report with 'azflow review' or retry with 'azflow review-post <task> --round N'. Set AZFLOW_ALLOW_MANUAL_PR_COMMENT=1 to override.";
  }

  if (options.allowBaseWrites) return null;

  const branchFor = context.branchFor ?? ((dir: string | null): string | null => (dir === null ? context.branch : null));
  const calls = gitCalls(normalized);

  for (const plan of pushPlans(normalized)) {
    const branch = branchFor(plan.dir);
    const targets = pushTargetRefs(plan, branch);
    const hitsBase = targets.some((target) => target !== null && isBaseRef(target, context.base));
    if (hitsBase) {
      return "Pushing to the protected base branch '" + context.base + "' is blocked. Commit on a task branch and open a PR. Set AZFLOW_ALLOW_BASE_WRITES=1 to override.";
    }
    // With an explicit refspec the push name already says what it moves, so an
    // explicit task-branch push or branch delete is allowed even from the base
    // branch — that is the documented step after `azflow claim` pushes the new
    // worktree branch, and cleaning up a merged branch is ordinary loop work.
    if (plan.refspecs.length > 0) continue;
    if (branch !== null && branch === context.base) {
      return "Pushing from the base branch '" + context.base + "' is blocked. Claim a task worktree first. Set AZFLOW_ALLOW_BASE_WRITES=1 to override.";
    }
  }

  for (const call of calls) {
    if (call.command !== "commit") continue;
    const branch = branchFor(call.dir);
    if (branch !== null && branch === context.base) {
      return "Committing on the base branch '" + context.base + "' is blocked. Work in a task worktree from 'azflow claim'. Set AZFLOW_ALLOW_BASE_WRITES=1 to override.";
    }
  }

  return null;
}

/** Decide whether a tool invocation is a disallowed sub-agent spawn. */
export function denyReasonForTool(
  toolName: string,
  reviewWindow: ReviewWindowCheck | null = null,
  now: number = Date.now(),
  headSha: string | null = null,
): string | null {
  if (!isSubagentTool(toolName)) return null;
  if (reviewWindow !== null && reviewWindowOpen(reviewWindow, now, headSha)) return null;
  return (
    "Spawning a sub-agent is blocked: the delivery loop runs single-agent to avoid mid-task overhead and quality loss. " +
    "To run an independent EGM review, open a review window with 'azflow review-open <task>' and spawn the reviewers inside it. " +
    "Set AZFLOW_ALLOW_SUBAGENTS=1 to override."
  );
}

/** The subset of a review window the guard reads; kept free of filesystem access. */
export interface ReviewWindowCheck {
  readonly engine: string;
  readonly expiresAt: string;
  /** Head SHA the window was opened for; a moved head closes the window. */
  readonly headSha?: string;
}

/**
 * A review window is open only while it targets EGM, has not expired, and — when
 * both sides are known — still points at the current head. A window bound to a
 * stale head cannot authorise a spawn after new work landed.
 */
export function reviewWindowOpen(
  window: ReviewWindowCheck,
  now: number,
  headSha: string | null = null,
): boolean {
  if (window.engine !== "egm") return false;
  const expires = Date.parse(window.expiresAt);
  if (!Number.isFinite(expires) || expires <= now) return false;
  if (window.headSha !== undefined && headSha !== null && window.headSha !== headSha) return false;
  return true;
}

/** Extract the command string from a Bash tool input. */
export function bashCommand(input: unknown): string {
  if (typeof input !== "object" || input === null) return "";
  const record = input as Record<string, unknown>;
  const value = record.command ?? record.input ?? record.cmd;
  return typeof value === "string" ? value : "";
}

export const SUBAGENT_TOOL_NAMES: readonly string[] = [...SUBAGENT_TOOLS];
