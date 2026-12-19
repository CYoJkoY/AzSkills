#!/usr/bin/env node

import path from "node:path";
import { fileURLToPath } from "node:url";
import { deliveryGuardStep } from "./delivery-guard.ts";
import { deliveryPromptStep } from "./delivery-prompt.ts";
import { deliverySessionStep } from "./delivery-session.ts";
import { deliveryStopStep } from "./delivery-stop.ts";
import { runWorkflowHook } from "./engineering-workflow.ts";
import { githubPolicyStep } from "./github-policy.ts";
import { allow, isRecord, readStdin, type HookResult } from "./hook-result.ts";
import { powershellGuardStep } from "./powershell-guard.ts";
import { steerStep } from "../taste/hooks/steer.ts";
import { temporaryFilesStep } from "../taste/hooks/temporary-files.ts";
import { temporaryGateStep } from "../taste/hooks/delivery-temporary-gate.ts";

export type EventName = "SessionStart" | "UserPromptSubmit" | "SubagentStart" | "PreToolUse" | "Stop" | "PostToolUse";

function eventName(value: unknown): EventName | null {
  if (!isRecord(value) || typeof value.hook_event_name !== "string") return null;
  const event = value.hook_event_name;
  return ["SessionStart", "UserPromptSubmit", "SubagentStart", "PreToolUse", "Stop", "PostToolUse"].includes(event)
    ? event as EventName
    : null;
}

export function combine(event: EventName, results: readonly HookResult[]): HookResult {
  const contexts = results
    .map((result) => result.stdout?.hookSpecificOutput)
    .filter((value): value is Record<string, unknown> => isRecord(value) && typeof value.additionalContext === "string")
    .map((value) => value.additionalContext as string);
  const errors = results.map((result) => result.stderr).filter((value): value is string => typeof value === "string" && value !== "");
  const denials = results
    .map((result) => result.stdout?.hookSpecificOutput)
    .filter((value): value is Record<string, unknown> => isRecord(value) && value.permissionDecision === "deny");
  const approvals = results
    .map((result) => result.stdout?.hookSpecificOutput)
    .filter((value): value is Record<string, unknown> => isRecord(value) && value.permissionDecision === "allow");
  const blocks = results
    .map((result) => result.stdout)
    .filter((value): value is Record<string, unknown> => isRecord(value) && value.decision === "block");
  let stdout: Record<string, unknown> = {continue: true};
  if (event === "Stop" && blocks.length > 0) {
    stdout = {decision: "block", reason: blocks.map((block) => String(block.reason ?? "")).filter(Boolean).join("\n")};
  } else if (event === "PreToolUse" && denials.length > 0) {
    stdout = {hookSpecificOutput: {hookEventName: event, permissionDecision: "deny", permissionDecisionReason: denials.map((deny) => String(deny.permissionDecisionReason ?? "")).filter(Boolean).join("\n")}};
  } else if (event === "PreToolUse" && approvals.length > 0) {
    stdout = {hookSpecificOutput: {hookEventName: event, permissionDecision: "allow", permissionDecisionReason: approvals.map((approval) => String(approval.permissionDecisionReason ?? "")).filter(Boolean).join("\n")}};
  }
  if (contexts.length > 0) {
    stdout.hookSpecificOutput = {
      ...(isRecord(stdout.hookSpecificOutput) ? stdout.hookSpecificOutput : {}),
      hookEventName: event,
      additionalContext: contexts.join("\n\n"),
    };
  }
  return {stdout, stderr: errors.join("\n"), exitCode: results.some((result) => result.exitCode !== undefined) ? 1 : undefined};
}

export async function dispatch(raw: string): Promise<HookResult> {
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return allow();
  }
  const event = eventName(input);
  if (event === null) return allow();
  const steps: HookResult[] = [];
  steps.push(await githubPolicyStep(raw));
  if (event === "SessionStart") {
    steps.push(await deliverySessionStep(raw));
    steps.push(await runWorkflowHook(input));
    steps.push(steerStep(raw));
    steps.push(await temporaryFilesStep(raw));
  } else if (event === "UserPromptSubmit") {
    steps.push(await runWorkflowHook(input));
    steps.push(await deliveryPromptStep(raw));
    steps.push(steerStep(raw));
    steps.push(await temporaryFilesStep(raw));
  } else if (event === "SubagentStart") {
    steps.push(await runWorkflowHook(input));
    steps.push(steerStep(raw));
    steps.push(await temporaryFilesStep(raw));
  } else if (event === "PreToolUse") {
    steps.push(await temporaryFilesStep(raw));
    steps.push(await temporaryGateStep(raw));
    steps.push(await deliveryGuardStep(raw));
    steps.push(powershellGuardStep(raw));
  } else if (event === "Stop") {
    steps.push(await runWorkflowHook(input));
    steps.push(await deliveryStopStep(raw));
    steps.push(await temporaryFilesStep(raw));
  } else if (event === "PostToolUse") {
    steps.push(steerStep(raw));
  }
  return combine(event, steps);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await dispatch(await readStdin());
  if (result.stdout !== undefined) process.stdout.write(JSON.stringify(result.stdout) + "\n");
  if (result.stderr !== undefined && result.stderr !== "") process.stderr.write(result.stderr + "\n");
  if (result.exitCode !== undefined) process.exitCode = result.exitCode;
}
