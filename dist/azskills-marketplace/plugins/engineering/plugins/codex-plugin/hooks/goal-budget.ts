import { allow, isRecord, permission, type HookResult } from "./hook-result.ts";

export async function goalBudgetStep(event: unknown): Promise<HookResult> {
  if (!isRecord(event) || !["create_goal", "goals.create_goal", "goals__create_goal"].includes(String(event.tool_name))) return allow();
  const args = event.tool_input;
  if (!isRecord(args) || !Object.hasOwn(args, "token_budget")) return allow();

  return permission("PreToolUse", "deny", "Native Goal token_budget is disabled by AzSkills. Retry create_goal with the same objective and omit token_budget entirely; do not send null, 0, 1, or an azflow budget as a substitute. A host-configured max_goal_token_budget is outside plugin control and must be removed from Codex configuration to disable host-injected defaults.");
}
