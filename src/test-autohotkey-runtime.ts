import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { copyFile, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { guardEvent, isDirectAutoHotkeyInvocation } from "../plugins/autohotkey-dev/scripts/runtime-guard.ts";
import { runScript } from "../plugins/autohotkey-dev/scripts/run-script.ts";
import type { CheckRunner, ScriptRunner } from "../plugins/autohotkey-dev/scripts/run-script.ts";

const hooks = JSON.parse(await readFile(new URL("../plugins/autohotkey-dev/hooks/autohotkey-hooks.json", import.meta.url), "utf8")).hooks;
assert.match(hooks.SessionStart[0].hooks[0].command, /engine-discovery\.ts/);
assert.match(hooks.UserPromptSubmit[0].hooks[0].command, /engine-discovery\.ts/);
assert.match(hooks.PreToolUse[0].hooks[0].command, /runtime-guard\.ts/);
assert.equal(isDirectAutoHotkeyInvocation('"C:\\Tools\\AutoHotkey64.exe" script.ahk'), true);
assert.equal(isDirectAutoHotkeyInvocation('node scripts/run-script.ts --version 2 --script script.ahk'), false);
assert.equal(isDirectAutoHotkeyInvocation('AutoHotkey64 script.ahk'), true);
assert.equal(isDirectAutoHotkeyInvocation('node scripts/run-script.ts --version 2 --script script.ahk; AutoHotkeyUX.exe script.ahk'), true);
assert.equal(isDirectAutoHotkeyInvocation('Start-Process "C:\\Tools\\Custom Interpreter.exe"', { ahk_1_executable: path.join(os.tmpdir(), "Custom Interpreter.exe") }), true);
assert.equal(guardEvent({ hook_event_name: "PreToolUse", tool_input: { command: "AutoHotkey.exe script.ahk" } }).hookSpecificOutput?.permissionDecision, "deny");
assert.equal(guardEvent({ hook_event_name: "PreToolUse", tool_input: { command: "node scripts/run-script.ts --version 1 --script script.ahk" } }).continue, true);
await assert.rejects(
  runScript(["--version", "1", "--script", "script.ahk"], async () => ({ ahk_1_executable: "", ahk_2_executable: process.execPath })),
  /not configured.*never searches/,
);
await assert.rejects(
  runScript(["--version", "2", "--script", "script.ahk"], async () => ({ ahk_1_executable: "", ahk_2_executable: "AutoHotkey.exe" })),
  /absolute \.exe path/,
);

const directory = await mkdtemp(path.join(os.tmpdir(), "azskills-autohotkey-runtime-"));
try {
  const script = path.join(directory, "script with spaces.ahk");
  const first = path.join(directory, "first.exe");
  const second = path.join(directory, "second.exe");
  await Promise.all([copyFile(process.execPath, first), copyFile(process.execPath, second)]);
  const settingsReader = async () => ({ ahk_1_executable: first, ahk_2_executable: second });
  const calls: { executable: string; args: string[]; options: { cwd: string; input?: string } }[] = [];
  const fakeCheck: CheckRunner = (executable, args, options) => {
    calls.push({ executable, args, options });
    return { status: 0, stdout: executable === first ? "1.1.37.02" : "2.0.35" };
  };
  const fakeRun: ScriptRunner = (executable, args, options) => {
    calls.push({ executable, args, options });
    const child = new EventEmitter();
    queueMicrotask(() => child.emit("close", 0, null));
    return child;
  };
  const args = (version: string) => ["--version", version, "--script", script];
  await runScript([...args("1"), "--validate"], settingsReader, fakeRun, fakeCheck);
  await runScript([...args("2"), "--", "--validate"], settingsReader, fakeRun, fakeCheck);
  assert.deepEqual(calls.map(({ executable, args }) => [executable, ...args]), [
    [first, "/ErrorStdOut=UTF-8", "*"],
    [first, "/ErrorStdOut=UTF-8", "/iLib", "*", script],
    [second, "/ErrorStdOut=UTF-8", "*"],
    [second, "/ErrorStdOut=UTF-8", "/Validate", script],
    [second, "/ErrorStdOut=UTF-8", script, "--validate"],
  ]);
  assert.match(calls[0]!.options.input!, /A_AhkVersion/);
  assert.equal(calls.every(({ options }) => options.cwd === directory), true);
  await assert.rejects(runScript(args("2"), async () => ({ ahk_1_executable: "", ahk_2_executable: first }), fakeRun, fakeCheck), /did not report AutoHotkey v2/);
  await assert.rejects(runScript(args("1"), settingsReader, fakeRun, (_executable, callArgs) => (
    callArgs.includes("/iLib") ? { status: 2, stderr: "syntax error" } : { status: 0, stdout: "1.1.37.02" }
  )), /validation failed.*syntax error/);
} finally {
  await rm(directory, { recursive: true, force: true });
}

console.log("AutoHotkey runtime guard tests passed.");
