import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

const engineDirectory = ["..", "plugins", ["go", "dot"].join("") + "-dev", "scripts"].join("/");
const { handleEvent, discoverEngines, formatDiscoveryContext, probeExecutable } = await import(new URL(`${engineDirectory}/engine-discovery.ts`, import.meta.url).href) as typeof import("../plugins/godot-dev/scripts/engine-discovery.ts");
const hooksPath = new URL(`${["..", "plugins", ["go", "dot"].join("") + "-dev", "hooks"].join("/")}/${["go", "dot"].join("")}-hooks.json`, import.meta.url);
const hooks = JSON.parse(await readFile(hooksPath, "utf8")).hooks;
for (const eventName of ["SessionStart", "UserPromptSubmit"]) {
  assert.match(hooks[eventName][0].hooks[0].command, /engine-discovery\.ts/);
}
assert.match(hooks.PreToolUse[0].hooks[0].command, /runtime-guard\.ts/);
const { DEFAULTS } = await import(new URL(`${engineDirectory}/settings.ts`, import.meta.url).href) as typeof import("../plugins/godot-dev/scripts/settings.ts");
const [firstKey, secondKey] = Object.keys(DEFAULTS) as [keyof typeof DEFAULTS, keyof typeof DEFAULTS];
const keys = { 3: firstKey, 4: secondKey };
const settings = {
  ...DEFAULTS,
  [keys[3]]: path.resolve("engine-three.exe"),
  [keys[4]]: path.resolve("engine-four.exe"),
};
type ProbeRunner = import("../plugins/godot-dev/scripts/engine-discovery.ts").ProbeRunner;
const calls: { executable: string; args: string[]; options: Parameters<ProbeRunner>[2] }[] = [];
const fakeSpawn: ProbeRunner = (executable, args, options) => {
  calls.push({ executable, args, options });
  return {
    status: 0,
    stdout: executable.includes("three") ? "3.7.stable.official" : "4.8.stable.official",
    stderr: "",
  };
};

assert.deepEqual(discoverEngines(settings, fakeSpawn), {
  3: { state: "available", executable: settings[keys[3]], version: "3.7.stable.official", reportedMajor: 3 },
  4: { state: "available", executable: settings[keys[4]], version: "4.8.stable.official", reportedMajor: 4 },
});
assert.equal(calls.length, 2);
assert.deepEqual(calls.map(({ args }) => args), [["--version"], ["--version"]]);
assert.equal(calls.every(({ options }) => options.windowsHide), true);

assert.equal(probeExecutable("", 3, fakeSpawn).state, "unconfigured");
assert.deepEqual(probeExecutable(path.resolve("gone.exe"), 3, () => ({ error: new Error("ENOENT") })), {
  state: "unavailable", executable: path.resolve("gone.exe"), detail: "ENOENT",
});
assert.equal(probeExecutable(path.resolve("wrong.exe"), 3, () => ({ status: 0, stdout: "4.8.stable", stderr: "" })).state, "wrong-major");
assert.equal(probeExecutable(path.resolve("bad.exe"), 3, () => ({ status: 0, stdout: "not an engine", stderr: "" })).state, "invalid");
assert.equal(probeExecutable(path.resolve("failed.exe"), 3, () => ({ status: 1, stdout: "3.7.stable", stderr: "" })).state, "unavailable");

const unusedSpawn = () => { throw new Error("Unconfigured paths must not be probed."); };
assert.equal(probeExecutable("engine.exe", 3, unusedSpawn).state, "invalid");
const unconfigured = formatDiscoveryContext(discoverEngines({ ...DEFAULTS, [keys[3]]: "", [keys[4]]: "" }, unusedSpawn));
assert.match(unconfigured, /3\.x: no executable is configured/);
assert.match(unconfigured, /4\.x: no executable is configured/);
assert.match(unconfigured, /locked to project\.godot/);

for (const eventName of ["SessionStart", "UserPromptSubmit"]) {
  const result = await handleEvent({ hook_event_name: eventName }, async () => settings, fakeSpawn);
  assert.ok(result);
  assert.equal(result.hookSpecificOutput.hookEventName, eventName);
  assert.match(result.hookSpecificOutput.additionalContext, /3\.7\.stable\.official/);
  assert.match(result.hookSpecificOutput.additionalContext, /4\.8\.stable\.official/);
}
assert.equal(await handleEvent({ hook_event_name: "PreToolUse" }, async () => settings, fakeSpawn), null);

console.log("Engine discovery hook tests passed.");
