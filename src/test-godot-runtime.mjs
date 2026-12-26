import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { assertEngineMajor, assertProjectArguments, detectProjectMajor, findGodot4UidFiles } from "../plugins/godot-dev/scripts/project-runtime.mjs";
import { guardEvent, isDirectGodotInvocation } from "../plugins/godot-dev/scripts/runtime-guard.mjs";

const enginePlugin = JSON.parse(await readFile(new URL("../plugins/godot-dev/.codex-plugin/plugin.json", import.meta.url), "utf8"));
const patchText = `+Use the ${enginePlugin.interface.displayName} plugin for engine checks.`;
for (const tool_name of ["apply_patch", "functions.apply_patch"]) {
  assert.equal(guardEvent({ hook_event_name: "PreToolUse", tool_name, tool_input: patchText }).continue, true);
}

assert.equal(detectProjectMajor("config_version=4\n"), 3);
assert.equal(detectProjectMajor("config_version=5\n"), 4);
assert.throws(() => detectProjectMajor("config_version=3\n"), /Cannot identify Godot major/);
assert.equal(assertEngineMajor(3, "3.6.1.stable.official"), 3);
assert.equal(assertEngineMajor(4, "4.8.stable.official"), 4);
assert.throws(() => assertEngineMajor(3, "4.8.stable.official"), /Refusing to run Godot 4 on a Godot 3 project/);
assert.throws(() => assertEngineMajor(4, "3.6.1.stable.official"), /Refusing to run Godot 3 on a Godot 4 project/);
assert.throws(() => assertEngineMajor(3, "not a Godot version"), /Cannot determine Godot engine major/);
assert.doesNotThrow(() => assertProjectArguments(["--headless", "--editor"]));
assert.throws(() => assertProjectArguments(["--path", "other-project"]), /bound to the detected project root/);

assert.equal(isDirectGodotInvocation("godot --headless --path project"), true);
assert.equal(isDirectGodotInvocation('"C:\\Godot\\Godot_v4.4.1-stable_win64.exe" --editor'), true);
assert.equal(isDirectGodotInvocation("node scripts/project-runtime.mjs --project game -- --headless"), false);
assert.equal(isDirectGodotInvocation("node scripts/project-runtime.mjs --project game -- godot --editor"), true);
assert.equal(guardEvent({ hook_event_name: "PreToolUse", tool_input: { command: "godot --headless" } }).hookSpecificOutput.permissionDecision, "deny");
assert.equal(guardEvent({ hook_event_name: "PreToolUse", tool_input: { command: "node project-runtime.mjs --project game" } }).continue, true);
assert.equal(guardEvent({ hook_event_name: "PostToolUse", tool_input: { command: "godot" } }).continue, true);

const temporary = await mkdtemp(path.join(os.tmpdir(), "azskills-godot-runtime-"));
try {
  const project = path.join(temporary, "project");
  await mkdir(path.join(project, "nested"), { recursive: true });
  await writeFile(path.join(project, "project.godot"), "config_version=4\n");
  await writeFile(path.join(project, "nested", "script.gd.uid"), "uid://abc\n");
  assert.equal((await findGodot4UidFiles(project)).length, 1);
  await rm(path.join(project, "nested", "script.gd.uid"));
  assert.equal((await findGodot4UidFiles(project)).length, 0);
  assert.equal(await readFile(path.join(project, "project.godot"), "utf8"), "config_version=4\n");
} finally {
  await rm(temporary, { recursive: true, force: true });
}

console.log("Godot runtime-lock regression tests passed.");
