import { spawnSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";

const engineName = ["Go", "dot"].join("");
import { readSettings } from "./settings.ts";
import type { Settings, SettingsReader } from "./settings.ts";
export interface HookEvent { hook_event_name?: string; tool_name?: string; tool_input?: string | { command?: string; cmd?: string; script?: string; args?: string[] } }
export type ProbeRunner = (executable: string, args: string[], options: { encoding: "utf8"; windowsHide: boolean }) => {
  error?: Error; status?: number | null; stdout?: string | null; stderr?: string | null;
};
interface ProbeResult { state: string; executable: string; detail?: string; version?: string; reportedMajor?: number }

export function probeExecutable(executable: string, expectedMajor: number, spawnSyncImpl: ProbeRunner = spawnSync): ProbeResult {
  if (!executable) return { state: "unconfigured", executable: "" };
  if (!path.isAbsolute(executable)) return { state: "invalid", executable, detail: "Expected an absolute executable path." };
  const result = spawnSyncImpl(executable, ["--version"], { encoding: "utf8", windowsHide: true });
  if (result.error) return { state: "unavailable", executable, detail: result.error.message };
  if (result.status !== 0) return { state: "unavailable", executable, detail: `Version check exited with status ${result.status}.` };
  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`.trim();
  const match = /\b(3|4)\.\d+(?:\.\d+)?\b/.exec(output);
  if (!match) return { state: "invalid", executable, detail: "The executable did not report a supported engine version." };
  const reportedMajor = Number(match[1]);
  const version = output.split(/\r?\n/, 1)[0];
  if (reportedMajor !== expectedMajor) return { state: "wrong-major", executable, version, reportedMajor };
  return { state: "available", executable, version, reportedMajor };
}

export function discoverEngines(settings: Settings, spawnSyncImpl: ProbeRunner = spawnSync) {
  return { 3: probeExecutable(settings.godot_3_executable.trim(), 3, spawnSyncImpl), 4: probeExecutable(settings.godot_4_executable.trim(), 4, spawnSyncImpl) };
}

function describe(major: number, result: ProbeResult) {
  const label = `${engineName} ${major}.x`;
  if (result.state === "available") return `${label}: available at ${result.executable} (${result.version}).`;
  if (result.state === "unconfigured") return `${label}: no executable is configured; this generation is not currently needed. Never search PATH or the system for it.`;
  if (result.state === "wrong-major") return `${label}: configured path reported ${engineName} ${result.reportedMajor}.x; unavailable for this project major (${result.executable}).`;
  return `${label}: configured executable is ${result.state} (${result.executable})${result.detail ? `: ${result.detail}` : ""}.`;
}

export function formatDiscoveryContext(results: ReturnType<typeof discoverEngines>) {
  return [
    `${engineName} Dev local runtime discovery:`,
    describe(3, results[3]),
    describe(4, results[4]),
    "Project runtime remains locked to project.godot; use the configured matching executable only.",
  ].join("\n");
}

export async function handleEvent(event: HookEvent | null, settingsReader: SettingsReader = readSettings, spawnSyncImpl: ProbeRunner = spawnSync) {
  if (!event || !["SessionStart", "UserPromptSubmit"].includes(event.hook_event_name ?? "")) return null;
  const results = discoverEngines(await settingsReader(), spawnSyncImpl);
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
    event = JSON.parse(await new Promise<string>((resolve, reject) => {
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
