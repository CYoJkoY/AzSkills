import { access, stat } from "node:fs/promises";
import { constants } from "node:fs";
import { pathToFileURL } from "node:url";
import { EXECUTABLE_KEYS, isExecutablePath, readSettings } from "./settings.mjs";

export async function probeExecutable(executable) {
  if (!executable) return { state: "unconfigured", executable: "" };
  try {
    if (!isExecutablePath(executable)) throw new Error("Expected an absolute .exe path.");
    if (!(await stat(executable)).isFile()) throw new Error("Not a file.");
    await access(executable, constants.F_OK | constants.X_OK);
    return { state: "configured", executable };
  } catch (error) {
    return { state: "unavailable", executable, detail: error instanceof Error ? error.message : String(error) };
  }
}

export async function discoverRuntimes(settings) {
  return Object.fromEntries(await Promise.all([1, 2].map(async (major) => [
    major,
    await probeExecutable(settings[EXECUTABLE_KEYS[major]]?.trim() ?? ""),
  ])));
}

function describe(major, result) {
  const label = `AutoHotkey v${major}`;
  if (result.state === "configured") return `${label}: configured at ${result.executable}.`;
  if (result.state === "unconfigured") return `${label}: no executable is configured; this version is not currently needed.`;
  return `${label}: configured executable is unavailable (${result.executable})${result.detail ? `: ${result.detail}` : ""}.`;
}

export function formatDiscoveryContext(results) {
  return [
    "AutoHotkey Dev local runtime discovery:",
    describe(1, results[1]),
    describe(2, results[2]),
    "Use only the configured executable through scripts/run-script.mjs; never search PATH or the whole system for AutoHotkey.",
  ].join("\n");
}

export async function handleEvent(event, settingsReader = readSettings) {
  if (!event || !["SessionStart", "UserPromptSubmit"].includes(event.hook_event_name)) return null;
  const results = await discoverRuntimes(await settingsReader());
  return {
    continue: true,
    hookSpecificOutput: {
      hookEventName: event.hook_event_name,
      additionalContext: formatDiscoveryContext(results),
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let event;
  try {
    event = JSON.parse(await new Promise((resolve, reject) => {
      let input = "";
      process.stdin.setEncoding("utf8");
      process.stdin.on("data", (chunk) => { input += chunk; });
      process.stdin.on("end", () => resolve(input));
      process.stdin.on("error", reject);
    }));
  } catch {
    process.exit(0);
  }
  try {
    const result = await handleEvent(event);
    if (result) process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch {
    process.exit(0);
  }
}
