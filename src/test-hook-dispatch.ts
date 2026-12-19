import assert from "node:assert/strict";
import { combine } from "../plugins/codex-plugin/hooks/dispatch.ts";
import type { HookResult } from "../plugins/codex-plugin/hooks/hook-result.ts";
import "./test-github-policy.ts";

const contextOf = (result: HookResult): string | undefined => {
  const output = result.stdout?.hookSpecificOutput;
  return typeof output === "object" && output !== null && typeof (output as Record<string, unknown>).additionalContext === "string"
    ? (output as Record<string, string>).additionalContext
    : undefined;
};

const decisionOf = (result: HookResult): Record<string, unknown> | undefined => {
  const output = result.stdout?.hookSpecificOutput;
  return typeof output === "object" && output !== null ? (output as Record<string, unknown>) : undefined;
};

const merged = combine("UserPromptSubmit", [
  { stdout: { continue: true, hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: "first" } } },
  { stdout: { continue: true, hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: "second" } }, stderr: "warn" },
]);
assert.equal(contextOf(merged), "first\n\nsecond");
assert.equal(merged.stderr, "warn");
assert.equal(merged.stdout?.continue, true);

const denied = combine("PreToolUse", [
  { stdout: { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", permissionDecisionReason: "safe" } } },
  { stdout: { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "blocked" } } },
  { stdout: { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "also blocked" } } },
]);
assert.equal(decisionOf(denied)?.permissionDecision, "deny");
assert.equal(decisionOf(denied)?.permissionDecisionReason, "blocked\nalso blocked");

const allowed = combine("PreToolUse", [
  { stdout: { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", permissionDecisionReason: "safe" } } },
]);
assert.equal(decisionOf(allowed)?.permissionDecision, "allow");

const stopped = combine("Stop", [
  { stdout: { decision: "block", reason: "notes missing" } },
  { stdout: { decision: "block", reason: "cleanup pending" } },
]);
assert.equal(stopped.stdout?.decision, "block");
assert.equal(stopped.stdout?.reason, "notes missing\ncleanup pending");

const quiet = combine("PostToolUse", []);
assert.deepEqual(quiet.stdout, { continue: true });
assert.equal(quiet.exitCode, undefined);

const failed = combine("PostToolUse", [{ exitCode: 2 }, { exitCode: undefined }]);
assert.equal(failed.exitCode, 1);

console.log("Hook dispatch tests passed: context merge order, deny precedence, allow fallback, Stop reason composition, and error propagation.");
