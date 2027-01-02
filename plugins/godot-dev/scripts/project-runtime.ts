import { readFile, readdir } from "node:fs/promises";
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readSettings } from "./settings.ts";

export function detectProjectMajor(projectFile: string): 3 | 4 {
  const match = projectFile.match(/^\s*config_version\s*=\s*(\d+)\s*$/m);
  if (match?.[1] === "4") return 3;
  if (match?.[1] === "5") return 4;
  throw new Error("Cannot identify Godot major version from project.godot (expected config_version=4 for Godot 3 or 5 for Godot 4).");
}

export function assertEngineMajor(projectMajor: number, versionOutput: string) {
  const match = versionOutput.match(/\b(3|4)\.\d+(?:\.\d+)?/);
  if (!match) throw new Error(`Cannot determine Godot engine major version from: ${versionOutput.trim() || "(empty version output)"}`);
  const engineMajor = Number(match[1]);
  if (engineMajor !== projectMajor) {
    throw new Error(`Refusing to run Godot ${engineMajor} on a Godot ${projectMajor} project. The project version is locked; configure and use only the matching executable.`);
  }
  return engineMajor;
}

export function assertProjectArguments(args: string[]) {
  if (args.some((argument) => argument === "--path" || argument === "--project" || argument.startsWith("--path=") || argument.startsWith("--project="))) {
    throw new Error("Do not pass a project path to the engine; --path is bound to the detected project root by this runner.");
  }
}

export async function findGodot4UidFiles(directory: string): Promise<string[]> {
  const result: string[] = [];
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === ".git") continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await findGodot4UidFiles(fullPath));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith(".uid")) result.push(fullPath);
  }
  return result;
}

function engineVersion(executable: string) {
  const result = spawnSync(executable, ["--version"], { encoding: "utf8", windowsHide: true });
  if (result.error) throw new Error(`Cannot run configured Godot executable '${executable}': ${result.error.message}`);
  if (result.status !== 0) throw new Error(`Godot version check failed for '${executable}' (exit ${result.status}): ${result.stderr?.trim() ?? ""}`);
  return `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
}

function parseArguments(argv: string[]) {
  const projectIndex = argv.indexOf("--project");
  if (projectIndex < 0 || projectIndex + 1 >= argv.length) {
    throw new Error('Usage: node project-runtime.ts --project "<project-root>" [-- <Godot arguments>]');
  }
  const project = path.resolve(argv[projectIndex + 1]!);
  const separator = argv.indexOf("--", projectIndex + 2);
  const engineArgs = separator < 0 ? [] : argv.slice(separator + 1);
  assertProjectArguments(engineArgs);
  return { project, engineArgs };
}

export async function runProject(argv = process.argv.slice(2), settingsReader = readSettings) {
  const { project, engineArgs } = parseArguments(argv);
  let projectFile;
  try {
    projectFile = await readFile(path.join(project, "project.godot"), "utf8");
  } catch (error) {
    throw new Error(`Cannot read project file at '${path.join(project, "project.godot")}': ${error instanceof Error ? error.message : String(error)}`);
  }
  const major = detectProjectMajor(projectFile);
  if (major === 3) {
    const uids = await findGodot4UidFiles(project);
    if (uids.length > 0) throw new Error(`Refusing to load this Godot 3 project: found ${uids.length} Godot 4 UID metadata file(s), including '${uids[0]}'. Remove or migrate these files deliberately before runtime verification.`);
  }
  const settings = await settingsReader();
  const settingKeys = { 3: "godot_3_executable", 4: "godot_4_executable" } as const;
  const executable = settings[settingKeys[major]]?.trim() ?? "";
  if (!executable) throw new Error("No executable is configured for the detected project major; static checks only.");
  if (!path.isAbsolute(executable)) throw new Error("The configured executable must be an absolute path; static checks only.");
  const version = engineVersion(executable);
  assertEngineMajor(major, version);
  const args = [...engineArgs, "--path", project];
  console.error(`Godot ${major} locked to project '${project}' using '${executable}'.`);
  const child = spawn(executable, args, { cwd: project, stdio: "inherit", windowsHide: true });
  const status = await new Promise<number>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
  if (status !== 0) process.exitCode = typeof status === "number" ? status : 1;
  return status;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    await runProject();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
