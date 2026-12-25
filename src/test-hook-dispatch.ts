import assert from "node:assert/strict";
import { combine, dispatch } from "../plugins/codex-plugin/hooks/dispatch.ts";
import { hookDisposition, withDisposition, type HookResult } from "../plugins/codex-plugin/hooks/hook-result.ts";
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
  { stdout: { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", updatedInput: { objective: "A goal" } } } },
  { stdout: { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "blocked" } } },
  { stdout: { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "also blocked" } } },
]);
assert.equal(decisionOf(denied)?.permissionDecision, "deny");
assert.equal(decisionOf(denied)?.permissionDecisionReason, "blocked\nalso blocked");
assert.equal(decisionOf(denied)?.updatedInput, undefined);

const allowed = combine("PreToolUse", [
  { stdout: { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", permissionDecisionReason: "safe", updatedInput: { objective: "A goal" } } } },
]);
assert.equal(decisionOf(allowed)?.permissionDecision, "allow");
assert.deepEqual(decisionOf(allowed)?.updatedInput, { objective: "A goal" });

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

const advisoryFailure = combine("PreToolUse", [
  withDisposition({ stderr: "taste unavailable", exitCode: 1 }, "advisory"),
  withDisposition({ stdout: { hookSpecificOutput: { permissionDecision: "deny", permissionDecisionReason: "diagnostic only" } } }, "advisory"),
]);
assert.equal(advisoryFailure.exitCode, undefined);
assert.deepEqual(advisoryFailure.stdout, { continue: true });
assert.match(advisoryFailure.stderr ?? "", /taste unavailable/);
assert.equal(withDisposition({}, "safety")[hookDisposition], "safety");

const rejectedShell = await dispatch(JSON.stringify({
  hook_event_name: "PreToolUse",
  tool_name: "exec_command",
  tool_input: { cmd: 'cmd /c "git push"' },
}));
assert.equal(rejectedShell.stdout?.hookSpecificOutput != null, true);
assert.match(JSON.stringify(rejectedShell.stdout), /PowerShell 7/);
assert.doesNotMatch(JSON.stringify(rejectedShell.stdout), /Temporary-file cleanup/);
assert.doesNotMatch(rejectedShell.stderr ?? "", /Temporary-file maintenance/);

console.log("Hook dispatch tests passed: context merge order, deny precedence, allow fallback, advisory isolation, Stop reason composition, and error propagation.");
