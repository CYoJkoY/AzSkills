import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleRequest } from "../plugins/godot-dev/scripts/mcp-server.ts";
import { DEFAULTS, PROPERTIES, readSettings, updateSettings } from "../plugins/godot-dev/scripts/settings.ts";

const directory = await mkdtemp(path.join(os.tmpdir(), "azskills-godot-settings-"));
const settingsFile = path.join(directory, "settings.json");
const pluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../plugins/godot-dev");

try {
  assert.deepEqual(await readSettings(settingsFile), DEFAULTS);
  for (const property of Object.values(PROPERTIES)) {
    assert.match(property.description, /不搜索 PATH 或系统/);
    assert.match(property.description, /不要下载或安装 Godot/);
    assert.match(property.description, /仅做静态检查/);
  }
  for (const skillPath of [
    path.join(pluginRoot, "skills/godot-3-dev/SKILL.md"),
    path.join(pluginRoot, "skills/godot-4-dev/SKILL.md"),
  ]) {
    const skill = await readFile(skillPath, "utf8");
    assert.match(skill, /A blank setting means that engine generation is not currently needed/);
    assert.doesNotMatch(skill, /from `PATH`/);
    assert.match(skill, /Never download or install Godot/);
    assert.match(skill, /continue with static checks/);
    assert.doesNotMatch(skill, /ideally 3\.6|ideally 4\.8/);
  }
  await updateSettings({ godot_3_executable: "C:\\Godot3\\godot.exe" }, settingsFile);
  const saved = await updateSettings({ godot_4_executable: "D:\\Godot4\\godot.exe" }, settingsFile);
  assert.deepEqual(saved, {
    godot_3_executable: "C:\\Godot3\\godot.exe",
    godot_4_executable: "D:\\Godot4\\godot.exe",
  });
  assert.deepEqual(await readSettings(settingsFile), saved);

  await assert.rejects(updateSettings({ godot_5_executable: "godot.exe" }, settingsFile), /Unknown Godot setting/);
  await assert.rejects(updateSettings({ godot_3_executable: 3 }, settingsFile), /must be a valid path string/);
  assert.deepEqual(await readSettings(settingsFile), saved, "invalid updates leave persisted settings unchanged");

  const initialized = await handleRequest({ id: 1, method: "initialize", params: { protocolVersion: "2025-11-25" } });
  assert.ok(initialized?.result?.capabilities);
  const capability = initialized.result.capabilities.extensions["openai/settings"];
  assert.deepEqual(capability, { readTool: "godot_settings_read", updateTool: "godot_settings_update" });
  const listed = await handleRequest({ id: 2, method: "tools/list" });
  assert.ok(listed?.result?.tools);
  assert.deepEqual(new Set(listed.result.tools.map((tool) => tool.name)), new Set(Object.values(capability)));
  const store = {
    readSettings: () => readSettings(settingsFile),
    updateSettings: (changes: unknown) => updateSettings(changes, settingsFile),
  };
  const read = await handleRequest({ id: 3, method: "tools/call", params: { name: "godot_settings_read", arguments: {} } }, store);
  assert.ok(read?.result);
  const content = read.result.structuredContent as { values: typeof saved };
  assert.equal(content.values.godot_3_executable, saved.godot_3_executable);
  const updated = await handleRequest({ id: 4, method: "tools/call", params: { name: "godot_settings_update", arguments: { set: saved } } }, store);
  assert.ok(updated?.result);
  assert.equal(updated.result.isError, false);
  const invalid = await handleRequest({
    id: 5,
    method: "tools/call",
    params: { name: "godot_settings_update", arguments: { set: { godot_3_executable: 3 } } },
  }, store);
  assert.ok(invalid?.result);
  assert.equal(invalid.result.isError, true);

  const config = JSON.parse(await readFile(path.join(pluginRoot, ".codex-plugin/mcp.json"), "utf8"));
  assert.equal(config.mcpServers["godot-dev"].args[0], "scripts/mcp-server.ts");
  console.log("Godot Dev settings tests passed.");
} finally {
  await rm(directory, { recursive: true, force: true });
}
