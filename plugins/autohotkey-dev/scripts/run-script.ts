import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { EXECUTABLE_KEYS, readSettings } from "./settings.ts";
import { probeExecutable } from "./engine-discovery.ts";
import type { SettingsReader } from "./settings.ts";
import type { EventEmitter } from "node:events";
export type ScriptRunner = (executable: string, args: string[], options: { cwd: string; stdio: "inherit"; windowsHide: boolean }) => Pick<EventEmitter, "once">;
export type CheckRunner = (executable: string, args: string[], options: { cwd: string; input?: string; encoding: "utf8"; timeout: number; windowsHide: boolean }) => {
  error?: Error; status?: number | null; stdout?: string | null; stderr?: string | null;
};

function parseArguments(argv: string[]) {
  const separator = argv.indexOf("--");
  const options = separator < 0 ? argv : argv.slice(0, separator);
  const scriptArgs = separator < 0 ? [] : argv.slice(separator + 1);
  const parsed = new Map<string, string | boolean | undefined>();
  for (let index = 0; index < options.length; index += 1) {
    const option = options[index]!;
    if (parsed.has(option) || !["--version", "--script", "--validate"].includes(option)) {
      throw new Error(`Unknown or repeated runner option: ${option}.`);
    }
    parsed.set(option, option === "--validate" ? true : options[++index]);
  }
  const version = parsed.get("--version");
  const scriptFile = parsed.get("--script");
  if ((version !== "1" && version !== "2") || typeof scriptFile !== "string" || path.extname(scriptFile).toLowerCase() !== ".ahk") {
    throw new Error('Usage: node run-script.ts --version <1|2> --script "<file.ahk>" [--validate] [-- <script arguments>]');
  }
  return { version: version === "1" ? 1 as const : 2 as const, script: path.resolve(scriptFile), scriptArgs, validateOnly: parsed.has("--validate") };
}

async function configuredExecutable(version: 1 | 2, settingsReader: SettingsReader) {
  const result = await probeExecutable((await settingsReader())[EXECUTABLE_KEYS[version]]?.trim() ?? "");
  if (result.state === "unconfigured") throw new Error(`AutoHotkey v${version} is not configured. Leave it disabled when that version is not needed; this runner never searches for an executable.`);
  if (result.state === "unavailable") throw new Error(`Configured AutoHotkey v${version} executable is unavailable at '${result.executable}': ${result.detail}`);
  return result.executable;
}

function runCheck(executable: string, args: string[], cwd: string, spawnSyncImpl: CheckRunner, input?: string) {
  const result = spawnSyncImpl(executable, args, { cwd, input, encoding: "utf8", timeout: 10000, windowsHide: true });
  if (result.error) throw new Error(`Cannot run configured AutoHotkey executable '${executable}': ${result.error.message}`);
  return result;
}

export async function runScript(argv = process.argv.slice(2), settingsReader: SettingsReader = readSettings, spawnImpl: ScriptRunner = spawn, spawnSyncImpl: CheckRunner = spawnSync) {
  const { version, script, scriptArgs, validateOnly } = parseArguments(argv);
  const executable = await configuredExecutable(version, settingsReader);
  const cwd = path.dirname(script);
  const errorSwitch = "/ErrorStdOut=UTF-8";
  const versionCheck = runCheck(executable, [errorSwitch, "*"], cwd, spawnSyncImpl, 'FileOpen("*", "w").Write(A_AhkVersion)\r\n');
  if (versionCheck.status !== 0 || !new RegExp(`^${version}\\.\\d+`).test(versionCheck.stdout?.trim() ?? "")) {
    throw new Error(`Configured executable '${executable}' did not report AutoHotkey v${version}.`);
  }
  const validationArgs = version === 1 ? ["/iLib", "*"] : ["/Validate"];
  const validation = runCheck(executable, [errorSwitch, ...validationArgs, script], cwd, spawnSyncImpl);
  if (validation.status !== 0) {
    const detail = `${validation.stdout ?? ""}\n${validation.stderr ?? ""}`.trim();
    throw new Error(`AutoHotkey validation failed for '${script}' (exit ${validation.status}): ${detail}`);
  }
  if (validateOnly) {
    console.error(`AutoHotkey v${version} validated '${script}' using '${executable}'.`);
    return 0;
  }
  const child = spawnImpl(executable, [errorSwitch, script, ...scriptArgs], { cwd, stdio: "inherit", windowsHide: true });
  const status = await new Promise<number>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
  if (status !== 0) process.exitCode = typeof status === "number" ? status : 1;
  return status;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    await runScript();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
