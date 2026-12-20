import { createInterface } from "node:readline";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { readSettings } from "./settings.mjs";

const directExecutable = /(?:^|[\s"'&;|()=])(?:[^\s"'&;|()=]*[\\/])?autohotkey(?:\d+|ux)?(?:[_-][a-z0-9._-]+)?(?:\.exe)?(?=[\s"'&;|()]|$)/i;

export function isDirectAutoHotkeyInvocation(command, settings = {}) {
  const names = Object.values(settings).filter(Boolean).map((value) => path.basename(value));
  return directExecutable.test(command) || names.some((name) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|[\\s"'&;|()=\\\\/])${escaped}(?=[\\s"'&;|()]|$)`, "i").test(command);
  });
}

export function guardEvent(event, settings = {}) {
  if (event?.hook_event_name !== "PreToolUse") return { continue: true };
  const input = event.tool_input;
  const command = typeof input === "string" ? input : input && typeof input === "object"
    ? [input.command, input.script, input.args].flat().filter((value) => typeof value === "string").join(" ")
    : "";
  if (!command || !isDirectAutoHotkeyInvocation(command, settings)) return { continue: true };
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: "Direct AutoHotkey execution is blocked. Use scripts/run-script.mjs with --version 1 or 2 and --script <file>; it validates and runs only the configured executable. Blank settings mean that version is not currently needed, and no system-wide search is allowed.",
    },
  };
}

async function main() {
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of input) {
    try {
      const event = JSON.parse(line);
      const settings = await readSettings().catch(() => ({}));
      process.stdout.write(`${JSON.stringify(guardEvent(event, settings))}\n`);
    } catch {
      process.stdout.write('{"continue":true}\n');
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
