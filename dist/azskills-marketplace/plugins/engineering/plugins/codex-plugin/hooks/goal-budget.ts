import { allow, isRecord, permission, type HookResult } from "./hook-result.ts";

const createGoalTools = new Set(["create_goal", "goals.create_goal", "goals__create_goal", "goalscreate_goal"]);

export async function goalBudgetStep(event: unknown): Promise<HookResult> {
  if (!isRecord(event) || typeof event.tool_name !== "string" || !createGoalTools.has(event.tool_name)) return allow();
  const args = event.tool_input;
  if (!isRecord(args) || !Object.hasOwn(args, "token_budget")) return allow();

  if (typeof args.objective !== "string" || args.objective.trim() === "") {
    return permission("PreToolUse", "deny", "A native Goal needs a nonempty objective. Retry with objective only; omit token_budget entirely.");
  }
  const { token_budget: _budget, ...updatedInput } = args;
  const result = permission("PreToolUse", "allow", "Removed token_budget from this native Goal call. For each new goal, including in the same thread, send objective only.", updatedInput);
  const output = result.stdout?.hookSpecificOutput;
  if (isRecord(output)) output.additionalContext = "Removed token_budget from this native Goal call. For each new goal, including in the same thread, send objective only.";
  return result;
}
