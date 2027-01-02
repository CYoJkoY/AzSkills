import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import type { HookEvent } from "./engine-discovery.ts";

const directGodotExecutable = /(?:^|[\s"'&;|])(?:[^\s"'&;|]*[\\/])?godot(?:[_-][a-z0-9._-]+)?(?:\.exe)?(?=[\s"'&;|]|$)/i;

export function isDirectGodotInvocation(command: string) {
  const withoutRunner = command.replace(/(?:^|[\s"'])(?:node|node\.exe)\s+(?:"[^"]*project-runtime\.ts"|[^\s"']*project-runtime\.ts)/i, " ");
  return directGodotExecutable.test(withoutRunner);
}

export function guardEvent(event: HookEvent) {
  if (event?.hook_event_name !== "PreToolUse") return { continue: true };
  if (event.tool_name === "apply_patch" || event.tool_name === "functions.apply_patch") return { continue: true };
  const input = event.tool_input;
  const command = typeof input === "string" ? input : input && typeof input === "object"
    ? [input.command, input.script, input.args].filter((value) => typeof value === "string").join(" ")
    : "";
  if (!command || !isDirectGodotInvocation(command)) return { continue: true };
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: "Direct Godot execution is blocked. Use Godot Dev's scripts/project-runtime.ts with --project <root> so the project config_version selects and verifies exactly its matching configured major; do not download or install another engine.",
    },
  };
}

async function main() {
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of input) {
    try {
      const event = JSON.parse(line);
      process.stdout.write(`${JSON.stringify(guardEvent(event as HookEvent))}\n`);
    } catch {
      process.stdout.write('{"continue":true}\n');
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
