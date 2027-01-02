#!/usr/bin/env node
// Tests for stub.ts. Upstream ships these against vitest; this port keeps every
// case but runs on node:assert so the skill's tools are verified by `npm test`
// with no extra dependency.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmdirSync, realpathSync, unlinkSync, lstatSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildStub } from "./stub.ts";
import process from "node:process";

const STUB = path.join(path.dirname(fileURLToPath(import.meta.url)), "stub.ts");

const SOURCE = [
  "// ==UserScript==",
  "// @name         Demo",
  "// @namespace    https://example.com/demo",
  "// @match        https://example.com/*",
  "// @grant        GM_getValue",
  "// @require      https://cdn.example.com/lib.js",
  "// ==/UserScript==",
  "",
  "/* ==UserConfig==",
  "general:",
  "  token:",
  "    title: Token",
  " ==/UserConfig== */",
  "",
  'console.log(GM_getValue("general.token"));',
  "",
].join("\n");

const results: { label: string; error: unknown }[] = [];
let group = "";
const tmpDirs: string[] = [];

const describe = (name: string, body: () => void) => {
  const previous = group;
  group = previous ? `${previous} > ${name}` : name;
  try {
    body();
  } finally {
    group = previous;
  }
};

const it = (name: string, arg2: (() => void) | object, arg3?: () => void) => {
  const body = typeof arg2 === "function" ? arg2 : arg3;
  assert.ok(body);
  try {
    body();
    results.push({ label: `${group} > ${name}`, error: null });
  } catch (error) {
    results.push({ label: `${group} > ${name}`, error });
  } finally {
    for (const dir of tmpDirs.splice(0)) cleanFixture(dir);
  }
};

function cleanFixture(dir: string) {
  assert.ok(lstatSync(dir).isDirectory());
  for (const name of ["demo.user.js", "demo.stub.user.js", "plain.js"]) {
    const file = path.join(dir, name);
    const info = lstatSync(file, { throwIfNoEntry: false });
    if (!info) continue;
    assert.ok(info.isFile());
    unlinkSync(file);
  }
  rmdirSync(dir);
  assert.equal(lstatSync(dir, { throwIfNoEntry: false }), undefined);
}

const expect = (actual: unknown, message?: string) => ({
  toBe: (value: unknown) => assert.strictEqual(actual, value, message),
  toEqual: (value: unknown) => assert.deepStrictEqual(actual, value, message),
  toMatch: (pattern: RegExp) => assert.match(String(actual), pattern, message),
  toContain: (value: string) =>
    assert.ok(String(actual).includes(value), message ?? `expected value to contain ${String(value)}`),
  toThrow: (pattern: RegExp) => {
    let thrown: unknown = null;
    try {
      if (typeof actual !== "function") throw new Error("Expected a function");
      actual();
    } catch (error) {
      thrown = error;
    }
    assert.notStrictEqual(thrown, null, message ?? "expected the call to throw");
    if (pattern instanceof RegExp) assert.match(thrown instanceof Error ? thrown.message : String(thrown), pattern, message);
  },
});

const tmpDir = () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "sc stub-"));
  tmpDirs.push(dir);
  return dir;
};

describe("buildStub", () => {
  it("保留整个头部和 UserConfig，在头部末尾追加指向源文件的 @require，正文为空", () => {
    const file = "/work/my project/demo.user.js";
    expect(buildStub(SOURCE, file)).toEqual(
      [
        "// ==UserScript==",
        "// @name         Demo",
        "// @namespace    https://example.com/demo",
        "// @match        https://example.com/*",
        "// @grant        GM_getValue",
        "// @require      https://cdn.example.com/lib.js",
        `// @require      ${pathToFileURL(file).href}`,
        "// ==/UserScript==",
        "",
        "/* ==UserConfig==",
        "general:",
        "  token:",
        "    title: Token",
        " ==/UserConfig== */",
        "",
      ].join("\n")
    );
  });

  it("没有脚本头时抛错", () => {
    expect(() => buildStub("console.log(1);", "/work/a.user.js")).toThrow(/==UserScript==/);
  });
});

// 这些用例真实 spawn node 子进程（满载时单次可达 1s），所以单独一组，不设单用例时间预算
describe("stub.ts 命令行", () => {
  it("相对路径按当前目录解析为绝对 file:// 地址，输出到 stdout", () => {
    const dir = tmpDir();
    writeFileSync(path.join(dir, "demo.user.js"), SOURCE);
    const res = spawnSync(process.execPath, [STUB, "demo.user.js"], { cwd: dir, encoding: "utf8" });
    expect(res.status).toBe(0);
    // 子进程的 cwd 是解析过符号链接的路径（macOS 的 /var → /private/var），期望值按同样方式计算
    const expected = pathToFileURL(path.join(realpathSync(dir), "demo.user.js")).href;
    expect(res.stdout).toContain(`// @require      ${expected}\n`);
  });

  it("-o 写入文件", () => {
    const dir = tmpDir();
    const src = path.join(dir, "demo.user.js");
    const out = path.join(dir, "demo.stub.user.js");
    writeFileSync(src, SOURCE);
    const res = spawnSync(process.execPath, [STUB, src, "-o", out], { encoding: "utf8" });
    expect(res.status).toBe(0);
    expect(readFileSync(out, "utf8")).toEqual(buildStub(SOURCE, src));
  });

  it("源文件没有脚本头时退出码为 2", () => {
    const dir = tmpDir();
    const src = path.join(dir, "plain.js");
    writeFileSync(src, "console.log(1);");
    const res = spawnSync(process.execPath, [STUB, src], { encoding: "utf8" });
    expect(res.status).toBe(2);
  });
});

assert.equal(tmpDirs.length, 0, "all test fixtures must be released");
const failures = results.filter((result) => result.error !== null);
for (const failure of failures) {
  console.error(`FAIL: ${failure.label}`);
  console.error(failure.error instanceof Error ? failure.error.stack : failure.error);
}
if (failures.length > 0) {
  console.error(`scriptcat-userscript stub.ts tests: ${failures.length} of ${results.length} failed`);
  process.exit(1);
}
process.stdout.write(`scriptcat-userscript stub.ts tests passed: ${results.length} cases\n`);
