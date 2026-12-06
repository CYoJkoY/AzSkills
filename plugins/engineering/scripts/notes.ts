import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { constants } from "node:fs";
import { copyFile, lstat, mkdir, readFile, readdir, realpath, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const lifecycles = new Set(["proposed", "implemented", "rejected", "archived"]);
const classes = new Set(["feature", "bug-fix", "simplification", "architecture", "process", "testing"]);
const sealName = "archived/.seals.json";

export interface NoteSnapshot {
  readonly files: Record<string, string>;
  readonly errors: string[];
}

export function notesRoot(project: string): string {
  return path.resolve(project, process.env.AGENT_NOTE_ROOT || ".agents/notes");
}

function inside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative);
}

function digest(content: Uint8Array): string {
  return createHash("sha256").update(content).digest("hex");
}

export function proseLines(content: string): string[] {
  let fence = "";
  let fenceLength = 0;
  let comment = false;
  const lines: string[] = [];
  for (const original of content.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n")) {
    if (fence !== "") {
      const closing = /^ {0,3}(`+|~+)\s*$/.exec(original)?.[1];
      if (closing?.[0] === fence && closing.length >= fenceLength) fence = "";
      continue;
    }
    let line = "";
    let offset = 0;
    while (offset < original.length) {
      if (comment) {
        const end = original.indexOf("-->", offset);
        if (end < 0) break;
        comment = false;
        offset = end + 3;
      } else {
        const start = original.indexOf("<!--", offset);
        if (start < 0) {
          line += original.slice(offset);
          break;
        }
        line += original.slice(offset, start);
        offset = start + 4;
        comment = true;
      }
    }
    const opening = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (opening) {
      fence = opening[0]!;
      fenceLength = opening.length;
    } else if (!/^\s*>/.test(line)) lines.push(line);
  }
  return lines;
}

async function seals(root: string): Promise<Record<string, string>> {
  const file = path.join(root, sealName);
  const info = await lstat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (info === null) return {};
  if (!info.isFile() || info.isSymbolicLink()) throw new Error("Archive seals must be a regular file");
  const value: unknown = JSON.parse(await readFile(file, "utf8"));
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Invalid archive seals");
  const result: Record<string, string> = {};
  for (const [name, hash] of Object.entries(value)) {
    if (!/^archived\/[^/]+\/[^/]+\.md$/.test(name) || typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash)) {
      throw new Error("Invalid archive seal: " + name);
    }
    result[name] = hash;
  }
  return result;
}

function committedSeals(root: string): Record<string, string> {
  const repository = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: root, encoding: "utf8", timeout: 5000 });
  if (repository.status !== 0) return {};
  const relative = path.relative(repository.stdout.trim(), path.join(root, sealName)).split(path.sep).join("/");
  if (relative.startsWith("../")) return {};
  const previous = spawnSync("git", ["show", "HEAD:" + relative], { cwd: root, encoding: "utf8", timeout: 5000 });
  if (previous.status !== 0) return {};
  const value: unknown = JSON.parse(previous.stdout);
  if (typeof value !== "object" || value === null || Array.isArray(value)
    || !Object.values(value).every((hash) => typeof hash === "string" && /^[a-f0-9]{64}$/.test(hash))) {
    throw new Error("Invalid committed archive seals");
  }
  return value as Record<string, string>;
}

export async function inspectNotes(root: string): Promise<NoteSnapshot> {
  const files: Record<string, string> = {};
  const errors: string[] = [];
  const contents = new Map<string, string>();
  const rootInfo = await lstat(root).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (rootInfo === null) return { files, errors };
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw new Error("Notes root must be a real directory");
  const rootReal = await realpath(root);
  async function walk(directory: string): Promise<void> {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, entry.name);
      const relative = path.relative(root, absolute).split(path.sep).join("/");
      if (entry.isSymbolicLink()) {
        errors.push(relative + ": symbolic links are not supported");
      } else if (entry.isDirectory()) {
        const segments = relative.split("/");
        if (segments.length === 1 && !lifecycles.has(entry.name)) errors.push(relative + ": unknown lifecycle");
        if (segments.length === 2 && !classes.has(entry.name)) errors.push(relative + ": unknown class");
        if (segments.length > 2) errors.push(relative + ": unexpected nested directory");
        await walk(absolute);
      } else if (entry.isFile() && entry.name.endsWith(".md")) {
        const bytes = await readFile(absolute);
        files[relative] = digest(bytes);
        contents.set(relative, bytes.toString("utf8"));
      }
    }
  }
  await walk(root);
  const archiveSeals = await seals(root);
  for (const [relative, hash] of Object.entries(committedSeals(root))) {
    if (archiveSeals[relative] !== hash || files[relative] !== hash) errors.push(relative + ": committed archive is immutable");
  }
  for (const [relative, content] of contents) {
    const [lifecycle = "", category = "", name = ""] = relative.split("/");
    const fail = (message: string): void => { errors.push(relative + ": " + message); };
    if (relative.split("/").length !== 3 || !lifecycles.has(lifecycle) || !classes.has(category) || !/^\d{4}-\d{2}-\d{2}-.+\.md$/.test(name)) {
      fail("expected <lifecycle>/<class>/YYYY-MM-DD-topic.md");
      continue;
    }
    if (lifecycle === "archived") {
      if (archiveSeals[relative] !== files[relative]) fail("archive seal missing or content changed");
      continue;
    }
    const lines = content.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
    const status = lifecycle === "rejected" ? /^Status: rejected — \S.+$/ : new RegExp("^Status: " + lifecycle + "$");
    if (!/^# Agent Note[:：] \S/.test(lines[0] ?? "") || lines[1] !== "" || !status.test(lines[2] ?? "") || lines[3] !== "") {
      fail("invalid title, blank lines, or lifecycle status header");
    }
    const prose = proseLines(content);
    if (prose.filter((line) => /^Status: (?:proposed|implemented|rejected)(?: — .+)?$/.test(line)).length !== 1) fail("expected exactly one status header");
    const headings = prose.filter((line) => line.startsWith("## ")).map((line) => line.replace(/[（(].*$/, "").trim());
    if (!["## Problem", "## 问题"].includes(headings[0] ?? "")) fail("first section must be Problem");
    const groups = lifecycle === "implemented"
      ? [["Decision", "决定", "决策"], ["Consequences", "后果", "影响", "结果", "影响与验证"]]
      : [["Proposal", "提议", "提案", "方案"], ...(lifecycle === "proposed" ? [["Acceptance criteria", "验收标准", "验收条件"], ["Risks", "风险"]] : [])];
    for (const group of [...groups, ["Alternatives considered", "备选方案", "替代方案"]]) {
      if (!group.some((heading) => headings.includes("## " + heading))) fail("missing section: " + group[0]);
    }
    if (lifecycle === "implemented" && headings.some((heading) => /^## (?:proposal|plan|migration plan|acceptance criteria|提议|提案|方案|计划|规划|迁移计划|验收标准|验收条件)$/i.test(heading))) {
      fail("implemented note still contains proposal sections");
    }
    for (const match of prose.join("\n").replace(/`[^`\n]*`/g, "").matchAll(/\[[^\]]*\]\(([^\s)]+)(?:\s+"[^"]*")?\)/g)) {
      const target = match[1]!;
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(target)) continue;
      const resolved = path.resolve(path.dirname(path.join(root, relative)), decodeURIComponent(target.split(/[?#]/)[0]!));
      const existing = await realpath(resolved).catch(() => null);
      if (existing === null) fail("missing relative link: " + target);
      else if (!inside(rootReal, existing)) fail("relative link escapes note root: " + target);
    }
  }
  for (const relative of Object.keys(archiveSeals)) {
    if (!(relative in files)) errors.push(relative + ": sealed archive missing");
  }
  return { files, errors: errors.sort() };
}

export async function archiveNote(root: string, relative: string): Promise<void> {
  const normalized = relative.split(path.sep).join("/");
  if (!/^implemented\/[^/]+\/\d{4}-\d{2}-\d{2}-.+\.md$/.test(normalized)) throw new Error("Only implemented notes may be archived");
  const snapshot = await inspectNotes(root);
  if (snapshot.errors.length > 0) throw new Error(snapshot.errors.join("\n"));
  if (!(normalized in snapshot.files)) throw new Error("Note does not exist: " + normalized);
  const source = path.join(root, normalized);
  for (const name of Object.keys(snapshot.files).filter((name) => !name.startsWith("archived/") && name !== normalized)) {
    const content = proseLines(await readFile(path.join(root, name), "utf8")).join("\n");
    for (const match of content.matchAll(/\[[^\]]*\]\(([^\s)]+)\)/g)) {
      const target = match[1]!.split(/[?#]/)[0]!;
      if (path.resolve(path.dirname(path.join(root, name)), decodeURIComponent(target)) === source) {
        throw new Error("Repair inbound link before archiving: " + name);
      }
    }
  }
  const destination = normalized.replace(/^implemented\//, "archived/");
  const currentSeals = await seals(root);
  if (destination in currentSeals) throw new Error("Archive seal already exists: " + destination);
  await mkdir(path.dirname(path.join(root, destination)), { recursive: true });
  await copyFile(source, path.join(root, destination), constants.COPYFILE_EXCL);
  currentSeals[destination] = snapshot.files[normalized]!;
  await writeFile(path.join(root, sealName), JSON.stringify(currentSeals, null, 2) + "\n", "utf8");
  await unlink(source);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const root = notesRoot(process.cwd());
    const command = process.argv[2] ?? "verify";
    if (command === "archive") await archiveNote(root, process.argv[3] ?? "");
    else if (command !== "verify") throw new Error("Usage: notes.ts verify | archive implemented/<class>/<note>.md");
    const snapshot = await inspectNotes(root);
    if (snapshot.errors.length > 0) throw new Error(snapshot.errors.join("\n"));
    process.stdout.write("Verified " + Object.keys(snapshot.files).length + " engineering note(s).\n");
  } catch (error) {
    process.stderr.write((error instanceof Error ? error.message : String(error)) + "\n");
    process.exitCode = 1;
  }
}
