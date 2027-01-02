import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const pluginName = ["go", "dot"].join("") + "-dev";
const runtimePath = new URL(`../plugins/${pluginName}/scripts/project-runtime.ts`, import.meta.url);
const { runProject } = await import(runtimePath.href) as typeof import("../plugins/godot-dev/scripts/project-runtime.ts");
const temporary = await mkdtemp(path.join(os.tmpdir(), "azskills-optional-runtime-"));
try {
  const project = path.join(temporary, "project");
  await mkdir(project);
  await writeFile(path.join(project, "project.godot"), "config_version=4\n");
  await assert.rejects(
    runProject(["--project", project], async () => ({ godot_3_executable: "", godot_4_executable: "" })),
    /No executable is configured.*static checks only/,
  );
} finally {
  await rm(temporary, { recursive: true, force: true });
}

console.log("Optional engine runtime tests passed.");
