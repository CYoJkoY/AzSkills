#!/usr/bin/env node
/*
 * julia-doctor: a structural and hazard check for a Julia project or package.
 *
 * Usage: node julia-doctor.ts [--root <dir>] [--app] [--strict] [--json] [--self-test]
 *
 * Checks the package layout (Project.toml, module file, tests, compat, manifest,
 * formatter) and scans src for type-instability and lifecycle hazards. Exit is
 * nonzero when an error is found, or when --strict promotes warnings.
 */

import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";

type Severity = "PASS" | "FAIL" | "WARN" | "INFO";

interface Finding {
  severity: Severity;
  check: string;
  detail: string;
}

interface Report {
  errors: Finding[];
  warnings: Finding[];
  info: Finding[];
  passed: Finding[];
}

const exists = (target: string): Promise<boolean> => stat(target).then(() => true).catch(() => false);

function stripComment(line: string): string {
  let inString = false;
  let out = "";
  for (const ch of line) {
    if (ch === '"') inString = !inString;
    if (ch === "#" && !inString) break;
    out += ch;
  }
  return out;
}

interface Toml {
  top: Record<string, string>;
  sections: Record<string, Record<string, string>>;
}

function parseToml(text: string): Toml {
  const top: Record<string, string> = {};
  const sections: Record<string, Record<string, string>> = {};
  let current: Record<string, string> | null = null;
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    const line = stripComment(raw).trim();
    if (line === "") continue;
    const section = /^\[([^\]]+)\]$/.exec(line);
    if (section !== null && section[1] !== undefined) {
      const name = section[1].trim();
      sections[name] = {};
      current = sections[name] ?? null;
      continue;
    }
    const pair = /^([A-Za-z0-9_.-]+)\s*=\s*(.*)$/.exec(line);
    if (pair === null || pair[1] === undefined) continue;
    const key = pair[1];
    const value = (pair[2] ?? "").trim();
    if (current !== null) current[key] = value;
    else top[key] = value;
  }
  return { top, sections };
}

function unquote(value: string): string {
  const v = value.trim();
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) return v.slice(1, -1);
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1);
  return v;
}

function arrayItems(value: string): string[] {
  const v = value.trim();
  if (!v.startsWith("[") || !v.endsWith("]")) return [];
  return v
    .slice(1, -1)
    .split(",")
    .map((item) => unquote(item.trim()))
    .filter((item) => item !== "");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function listJuliaFiles(root: string): Promise<string[]> {
  const files: string[] = [];
  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile() && full.endsWith(".jl")) files.push(full);
    }
  }
  await walk(path.join(root, "src"));
  return files.sort();
}

async function analyze(root: string, options: { app: boolean }): Promise<Report> {
  const report: Report = { errors: [], warnings: [], info: [], passed: [] };
  const fail = (check: string, detail: string): void => {
    report.errors.push({ severity: "FAIL", check, detail });
  };
  const warn = (check: string, detail: string): void => {
    report.warnings.push({ severity: "WARN", check, detail });
  };
  const info = (check: string, detail: string): void => {
    report.info.push({ severity: "INFO", check, detail });
  };
  const pass = (check: string, detail: string): void => {
    report.passed.push({ severity: "PASS", check, detail });
  };

  const projectPath = path.join(root, "Project.toml");
  if (!(await exists(projectPath))) {
    fail("project-toml", "Project.toml is missing; a Julia package needs one");
    return report;
  }
  const toml = parseToml(await readFile(projectPath, "utf8"));
  const name = toml.top.name !== undefined ? unquote(toml.top.name) : undefined;
  const uuid = toml.top.uuid !== undefined ? unquote(toml.top.uuid) : undefined;
  const version = toml.top.version !== undefined ? unquote(toml.top.version) : undefined;

  if (name === undefined || name === "") fail("project-name", "[name] is missing");
  else pass("project-name", "name = " + name);
  if (uuid === undefined || uuid === "") {
    fail("project-uuid", "[uuid] is missing");
  } else if (!/^[0-9a-fA-F-]{36}$/.test(uuid)) {
    warn("project-uuid", "uuid is not a 36-character UUID: " + uuid);
  } else {
    pass("project-uuid", "uuid is well formed");
  }
  if (version === undefined || version === "") warn("project-version", "[version] is missing");
  else pass("project-version", "version = " + version);

  if (name !== undefined && name !== "") {
    const srcFile = path.join(root, "src", name + ".jl");
    if (!(await exists(srcFile))) {
      fail("module-file", "src/" + name + ".jl is missing");
    } else {
      const src = await readFile(srcFile, "utf8");
      const modulePattern = new RegExp("^\\s*module\\s+" + escapeRegExp(name) + "\\b", "m");
      if (!modulePattern.test(src)) fail("module-name", "src/" + name + ".jl does not define module " + name);
      else pass("module-name", "module " + name + " matches the file name");
    }
  }

  const compat = toml.sections.compat ?? {};
  if (!Object.prototype.hasOwnProperty.call(compat, "julia")) {
    fail("compat-julia", "[compat] does not list julia");
  } else {
    pass("compat-julia", "julia = " + unquote(compat.julia ?? ""));
  }
  const deps = toml.sections.deps ?? {};
  for (const dep of Object.keys(deps)) {
    if (!Object.prototype.hasOwnProperty.call(compat, dep)) {
      warn("compat-dep", "dependency " + dep + " has no [compat] bound");
    }
  }

  const testFile = path.join(root, "test", "runtests.jl");
  if (!(await exists(testFile))) {
    fail("tests", "test/runtests.jl is missing");
  } else {
    const testText = await readFile(testFile, "utf8");
    if (!/@testset\b/.test(testText)) fail("tests-testset", "test/runtests.jl has no @testset");
    else pass("tests-testset", "test/runtests.jl declares at least one @testset");
  }
  const hasTestProject = await exists(path.join(root, "test", "Project.toml"));
  const extras = toml.sections.extras ?? {};
  const targetsTest = toml.sections.targets !== undefined && toml.sections.targets.test !== undefined
    ? arrayItems(toml.sections.targets.test)
    : [];
  const hasTestDep = hasTestProject
    || Object.prototype.hasOwnProperty.call(extras, "Test")
    || targetsTest.includes("Test");
  if (!hasTestDep) warn("tests-deps", "no test dependencies declared (test/Project.toml or [extras]/[targets])");

  const hasManifest = await exists(path.join(root, "Manifest.toml"));
  if (options.app && !hasManifest) fail("manifest", "application is missing Manifest.toml");
  else if (!hasManifest) info("manifest", "no Manifest.toml (fine for a registered library)");
  else pass("manifest", "Manifest.toml present");

  if (await exists(path.join(root, ".JuliaFormatter.toml"))) pass("formatter", ".JuliaFormatter.toml present");
  else warn("formatter", "no .JuliaFormatter.toml; the tree has no committed format");

  const files = await listJuliaFiles(root);
  let inbounds = 0;
  for (const file of files) {
    const rel = path.relative(root, file).split(path.sep).join("/");
    const lines = (await readFile(file, "utf8")).split("\n");
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index] ?? "";
      const loc = rel + ":" + (index + 1);
      if (/::Any\b/.test(line)) warn("any-type", loc + " annotates ::Any");
      if (/\bVector\{Any\}/.test(line) || /\bDict\{Any,\s*Any\}/.test(line)) {
        warn("any-container", loc + " uses an Any element type in a container");
      }
      if (/\beval\(/.test(line)) warn("eval", loc + " calls eval; keep it out of runtime paths");
      if (/@eval\b/.test(line)) warn("eval", loc + " uses @eval; keep it out of runtime paths");
      if (/^\s*global\s+/.test(line) && line.includes("=")) warn("global", loc + " assigns a global");
      if (/@time\b/.test(line) && !/@btime\b/.test(line)) warn("time-macro", loc + " uses @time in src; time in a benchmark script");
      const matches = line.match(/@inbounds\b/g);
      if (matches !== null) inbounds += matches.length;
    }
  }
  if (inbounds > 0) info("inbounds", "@inbounds appears " + inbounds + " time(s); confirm the bounds are proven");

  return report;
}

function render(report: Report): void {
  const order: Finding[] = [...report.errors, ...report.warnings, ...report.info, ...report.passed];
  for (const finding of order) {
    console.log("[" + finding.severity + "] " + finding.check + ": " + finding.detail);
  }
  console.log(
    "julia-doctor: " + report.errors.length + " error(s), " + report.warnings.length + " warning(s), "
      + report.info.length + " note(s), " + report.passed.length + " passed.",
  );
}

async function writeFixture(dir: string, files: Record<string, string>): Promise<void> {
  for (const [relative, content] of Object.entries(files)) {
    const full = path.join(dir, relative);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, content, "utf8");
  }
}

async function selfTest(): Promise<void> {
  const base = await mkdtemp(path.join(tmpdir(), "julia-doctor-"));
  try {
    const good = path.join(base, "GoodPkg");
    await writeFixture(good, {
      "Project.toml": [
        'name = "GoodPkg"',
        'uuid = "11111111-1111-1111-1111-111111111111"',
        'version = "0.1.0"',
        "",
        "[compat]",
        'julia = "1.9"',
        "",
      ].join("\n"),
      "src/GoodPkg.jl": "module GoodPkg\n\nsolve(x) = x\n\nend\n",
      "test/runtests.jl": 'using Test\n@testset "GoodPkg" begin\n    @test solve(1) == 1\nend\n',
      "test/Project.toml": '[deps]\nTest = "8dfed614-e22c-5e08-85e1-65c5234f0b40"\n',
      "Manifest.toml": "# pinned\n",
      ".JuliaFormatter.toml": 'style = "default"\n',
    });
    const goodReport = await analyze(good, { app: false });
    assert.equal(goodReport.errors.length, 0, "good fixture should have no errors");
    assert.equal(goodReport.warnings.length, 0, "good fixture should have no warnings");

    const bad = path.join(base, "BadPkg");
    await writeFixture(bad, {
      "Project.toml": [
        'name = "BadPkg"',
        'uuid = "not-a-uuid"',
        "",
        "[deps]",
        'Foo = "00000000-0000-0000-0000-000000000000"',
        "",
        "[compat]",
        'Foo = "1"',
        "",
      ].join("\n"),
      "src/BadPkg.jl": [
        "module Wrong",
        "const V = Vector{Any}()",
        "function h(x)",
        "    global y = 1",
        "    @time x",
        "    return x::Any",
        "end",
        "end",
        "",
      ].join("\n"),
    });
    const badReport = await analyze(bad, { app: true });
    assert.ok(badReport.errors.length >= 2, "bad fixture should report multiple errors");
    assert.ok(badReport.warnings.length >= 2, "bad fixture should report warnings");
    const checks = [...badReport.errors, ...badReport.warnings].map((finding) => finding.check);
    for (const expected of ["module-name", "compat-julia", "manifest", "tests", "time-macro"]) {
      assert.ok(checks.includes(expected), "bad fixture should report " + expected);
    }
    assert.ok(checks.includes("any-type") || checks.includes("any-container"), "bad fixture should flag Any usage");
    console.log("julia-doctor self-test passed");
  } finally {
    await rm(base, { recursive: true, force: true });
  }
}

function valueOf(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  if (index < 0) return undefined;
  return args[index + 1];
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    console.log(
      "Usage: node julia-doctor.ts [--root <dir>] [--app] [--strict] [--json] [--self-test]",
    );
    return;
  }
  if (args.includes("--self-test")) {
    await selfTest();
    return;
  }
  const root = path.resolve(valueOf(args, "--root") ?? process.cwd());
  const info = await stat(root).catch(() => null);
  if (info === null || !info.isDirectory()) {
    console.error("julia-doctor: --root is not a directory: " + root);
    process.exitCode = 2;
    return;
  }
  const report = await analyze(root, { app: args.includes("--app") });
  if (args.includes("--json")) {
    const ok = report.errors.length === 0 && (!args.includes("--strict") || report.warnings.length === 0);
    process.stdout.write(JSON.stringify({ ok, root, ...report }, null, 2) + "\n");
  } else {
    render(report);
  }
  if (report.errors.length > 0) process.exitCode = 1;
  else if (args.includes("--strict") && report.warnings.length > 0) process.exitCode = 1;
}

await main();
