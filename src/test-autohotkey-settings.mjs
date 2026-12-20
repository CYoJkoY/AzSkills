import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DEFAULTS, PROPERTIES, readSettings, settingsResult, updateSettings } from "../plugins/autohotkey-dev/scripts/settings.mjs";
import { discoverRuntimes, formatDiscoveryContext, handleEvent } from "../plugins/autohotkey-dev/scripts/engine-discovery.mjs";
import { handleRequest } from "../plugins/autohotkey-dev/scripts/mcp-server.mjs";

const directory = await mkdtemp(path.join(os.tmpdir(), "azskills-autohotkey-settings-"));
const settingsFile = path.join(directory, "settings.json");
try {
  assert.deepEqual(await readSettings(settingsFile), DEFAULTS);
  assert.equal(Object.keys(PROPERTIES).length, 2);
  assert.equal(settingsResult(DEFAULTS).schema.required, undefined);
  const executable = path.join(directory, "AutoHotkey.exe");
  const saved = await updateSettings({ ahk_1_executable: ` ${executable} ` }, settingsFile);
  assert.deepEqual(saved, { ahk_1_executable: executable, ahk_2_executable: "" });
  assert.deepEqual(await readSettings(settingsFile), saved);
  assert.match(await readFile(settingsFile, "utf8"), /ahk_1_executable/);
  await assert.rejects(updateSettings({ ahk_3_executable: "x.exe" }, settingsFile), /Unknown AutoHotkey setting/);
  await assert.rejects(updateSettings({ ahk_2_executable: 3 }, settingsFile), /must be a valid path string/);
  await assert.rejects(updateSettings({ ahk_2_executable: "AutoHotkey.exe" }, settingsFile), /absolute \.exe path or blank/);
  await assert.rejects(stat(executable), { code: "ENOENT" });
  assert.equal((await discoverRuntimes(saved))[1].state, "unavailable");
  for (const hook_event_name of ["SessionStart", "UserPromptSubmit"]) {
    const result = await handleEvent({ hook_event_name }, async () => saved);
    assert.equal(result.hookSpecificOutput.hookEventName, hook_event_name);
    assert.ok(result.hookSpecificOutput.additionalContext.includes(executable));
  }
  const init = await handleRequest({ method: "initialize", id: 1 });
  const capability = init.result.capabilities.extensions["openai/settings"];
  const store = { readSettings: () => readSettings(settingsFile), updateSettings: (changes) => updateSettings(changes, settingsFile) };
  const read = await handleRequest({ method: "tools/call", id: 2, params: { name: capability.readTool } }, store);
  assert.deepEqual(read.result.structuredContent.values, saved);
  const clear = await handleRequest({ method: "tools/call", id: 3, params: { name: capability.updateTool, arguments: { set: { ahk_1_executable: "" } } } }, store);
  assert.deepEqual(clear.result.structuredContent.values, DEFAULTS);
  assert.deepEqual(await discoverRuntimes({ ahk_1_executable: "", ahk_2_executable: "" }), {
    1: { state: "unconfigured", executable: "" },
    2: { state: "unconfigured", executable: "" },
  });
  const context = formatDiscoveryContext(await discoverRuntimes({ ahk_1_executable: "", ahk_2_executable: "" }));
  assert.match(context, /not currently needed/);
  assert.match(context, /never search PATH or the whole system/);
} finally {
  await rm(directory, { recursive: true, force: true });
}

console.log("AutoHotkey settings tests passed.");
