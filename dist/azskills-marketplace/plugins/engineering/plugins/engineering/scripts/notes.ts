import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { lstat, mkdir, readFile, readdir, realpath, rename, unlink, writeFile } from "node:fs/promises";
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
  if (process.env.AGENT_NOTE_ROOT) return path.resolve(project, process.env.AGENT_NOTE_ROOT);
  const preferred = path.resolve(project, "docs/decisions");
  const legacy = path.resolve(project, ".agents/notes");
  if (hasNoteFiles(legacy)) {
    if (hasNoteFiles(preferred)) throw new Error("Both docs/decisions and .agents/notes exist; consolidate the records or select AGENT_NOTE_ROOT explicitly");
    return legacy;
  }
  return preferred;
}

function hasNoteFiles(root: string): boolean {
  if (!existsSync(root)) return false;
  try {
    return readdirSync(root, { recursive: true, withFileTypes: true }).some(
      (entry) => entry.isFile() || entry.isSymbolicLink(),
    );
  } catch {
    return true;
  }
}

function inside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative);
}

function digest(content: Uint8Array): string {
  return createHash("sha256").update(Buffer.from(content).toString("utf8").replace(/\r\n?/g, "\n")).digest("hex");
}

export function proseLines(content: string): string[] {
  return renderedLines(content, true);
}

function renderedLines(content: string, structural: boolean): string[] {
  let fence = "";
  let fenceLength = 0;
  let comment = false;
  let previousBlank = true;
  let indentedCode = false;
  let listIndent = 0;
  const lines: string[] = [];
  for (const raw of content.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n")) {
    const quoted = /^ {0,3}>/.test(raw);
    const original = raw.replace(/^(?: {0,3}>[ \t]?)+/, "").replace(/\t/g, "    ");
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
    const indentation = /^ */.exec(line)![0].length;
    const list = /^ {0,3}(?:[-+*]|\d+[.)])\s+/.exec(line.slice(Math.min(listIndent, indentation)));
    if (list) listIndent = Math.min(listIndent, indentation) + list[0].length;
    else if (line.trim() && indentation < listIndent) listIndent = 0;
    const codeIndent = listIndent + 4;
    if (line.trim() && indentation >= codeIndent && (previousBlank || indentedCode)) {
      indentedCode = true;
      continue;
    }
    if (line.trim()) indentedCode = false;
    previousBlank = line.trim() === "";
    const opening = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (opening) {
      fence = opening[0]!;
      fenceLength = opening.length;
    } else if (!structural || !quoted) {
      lines.push(line);
    }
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

async function committedSeals(root: string): Promise<Record<string, string>> {
  const roots = [root];
  if (path.basename(root) === "decisions" && path.basename(path.dirname(root)) === "docs") {
    roots.push(path.resolve(root, "../../.agents/notes"));
  } else if (path.basename(root) === "notes" && path.basename(path.dirname(root)) === ".agents") {
    roots.push(path.resolve(root, "../../docs/decisions"));
  }
  let directory = root;
  while (await lstat(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  }) === null) {
    const parent = path.dirname(directory);
    if (parent === directory) return {};
    directory = parent;
  }
  const repository = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: directory, encoding: "utf8", timeout: 5000 });
  if (repository.status !== 0) return {};
  directory = repository.stdout.trim();
  const head = spawnSync("git", ["rev-parse", "--verify", "HEAD"], { cwd: directory, encoding: "utf8", timeout: 5000 });
  if (head.status !== 0) return {};
  const relatives = roots.map((sealRoot) => path.relative(directory, path.join(sealRoot, sealName)).split(path.sep).join("/"));
  if (relatives.some((relative) => relative.startsWith("../"))) return {};
  const history = spawnSync("git", ["log", "--reverse", "--topo-order", "--format=%H", "--", ...relatives], { cwd: directory, encoding: "utf8", timeout: 5000 });
  if (history.status !== 0) throw new Error("Cannot read archive seal history");
  const result: Record<string, string> = {};
  const selected = new Set(Object.keys(await seals(root)));
  const revisions = history.stdout.trim().split(/\r?\n/).filter(Boolean);
  if (revisions.length === 0) return result;
  const entries = revisions.flatMap((revision) => relatives.map((relative) => ({ revision, relative })));
  const blobs = spawnSync("git", ["cat-file", "--batch"], { cwd: directory, input: entries.map(({ revision, relative }) => revision + ":" + relative + "\n").join(""), maxBuffer: 64 * 1024 * 1024, timeout: 5000 });
  if (blobs.status !== 0) throw new Error("Cannot read committed archive seal history");
  let offset = 0;
  for (const { revision, relative } of entries) {
    const end = blobs.stdout.indexOf(10, offset);
    if (end < 0) throw new Error("Incomplete archive seal history");
    const header = blobs.stdout.subarray(offset, end).toString("utf8");
    offset = end + 1;
    if (header.endsWith(" missing")) continue;
    const match = /^[a-f0-9]+ blob (\d+)$/.exec(header);
    if (match === null) throw new Error("Cannot read committed archive seals at " + revision);
    const length = Number(match[1]);
    if (offset + length >= blobs.stdout.length || blobs.stdout[offset + length] !== 10) throw new Error("Incomplete archive seal blob at " + revision);
    const text = blobs.stdout.subarray(offset, offset + length).toString("utf8");
    offset += length + 1;
    const value: unknown = JSON.parse(text);
    if (typeof value !== "object" || value === null || Array.isArray(value)
      || !Object.entries(value).every(([name, hash]) => /^archived\/[^/]+\/[^/]+\.md$/.test(name) && typeof hash === "string" && /^[a-f0-9]{64}$/.test(hash))) {
      throw new Error("Invalid committed archive seals");
    }
    for (const [name, hash] of Object.entries(value)) {
      if (relative === relatives[0]) selected.add(name);
      if (!(name in result)) result[name] = hash as string;
    }
  }
  const alternate = roots[1];
  if (alternate !== undefined) {
    const retained = await seals(alternate);
    for (const [name, hash] of Object.entries(result)) {
      if (selected.has(name) || retained[name] !== hash) continue;
      const archive = path.join(alternate, name);
      const info = await lstat(archive).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return null;
        throw error;
      });
      if (info?.isFile() && !info.isSymbolicLink() && digest(await readFile(archive)) === hash) delete result[name];
    }
  }
  return result;
}

function destination(text: string): string {
  const input = text.trimStart();
  let target = "";
  let depth = 0;
  const angle = input.startsWith("<");
  for (let offset = angle ? 1 : 0; offset < input.length; offset++) {
    const character = input[offset]!;
    if (character === "\\" && offset + 1 < input.length) {
      target += input[++offset];
    } else if (angle && character === ">") {
      return target;
    } else if (!angle && (/\s/.test(character) || (character === ")" && depth === 0))) {
      if (depth !== 0) throw new Error("Unbalanced Markdown link destination");
      return target;
    } else {
      if (!angle && character === "(") depth++;
      if (!angle && character === ")") depth--;
      target += character;
    }
  }
  if (angle || depth !== 0) throw new Error("Unterminated Markdown link destination");
  return target;
}

function withoutInlineCode(text: string): string {
  const runs = [...text.matchAll(/`+/g)];
  const next = new Map<number, number>();
  const closing = new Map<number, number>();
  for (let index = runs.length - 1; index >= 0; index--) {
    const length = runs[index]![0].length;
    const target = next.get(length);
    if (target !== undefined) closing.set(index, target);
    next.set(length, index);
  }
  const output: string[] = [];
  let offset = 0;
  for (let index = 0; index < runs.length; index++) {
    const target = closing.get(index);
    if (target === undefined) continue;
    const start = runs[index]!.index!;
    const end = runs[target]!.index! + runs[target]![0].length;
    output.push(text.slice(offset, start), text.slice(start, end).replace(/[^\n]/g, " "));
    offset = end;
    index = target;
  }
  output.push(text.slice(offset));
  return output.join("");
}

function relativeLinks(content: string): string[] {
  const text = withoutInlineCode(renderedLines(content, false).join("\n"));
  const targets: string[] = [];
  const definitions = new Set<string>();
  const label = (value: string): string => value.trim().replace(/\s+/g, " ").toLowerCase();
  for (const match of text.matchAll(/^ {0,3}\[([^\]]+)\]:[ \t]*(.+)$/gm)) {
    definitions.add(label(match[1]!));
    targets.push(destination(match[2]!));
  }
  for (const match of text.matchAll(/\[[^\]]*\]\(/g)) {
    targets.push(destination(text.slice(match.index! + match[0].length)));
  }
  for (const match of text.matchAll(/\[([^\]]+)\]\[([^\]]*)\]/g)) {
    if (!definitions.has(label(match[2] || match[1]!))) throw new Error("Undefined Markdown reference: " + (match[2] || match[1]));
  }
  return targets.filter((target) => target !== "" && !/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(target));
}

function linkPath(file: string, target: string): string {
  let pathname = target.split(/[?#]/)[0]!;
  try {
    pathname = decodeURIComponent(pathname);
  } catch (error) {
    if (!(error instanceof URIError)) throw error;
  }
  return path.resolve(path.dirname(file), pathname);
}

export async function inspectNotes(root: string): Promise<NoteSnapshot> {
  const files: Record<string, string> = {};
  const errors: string[] = [];
  const contents = new Map<string, string>();
  const rootInfo = await lstat(root).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  let historicalSeals: Record<string, string> = {};
  try {
    historicalSeals = await committedSeals(root);
  } catch (error) {
    errors.push(sealName + ": " + (error instanceof Error ? error.message : String(error)));
  }
  if (rootInfo === null) {
    for (const relative of Object.keys(historicalSeals)) errors.push(relative + ": committed archive is immutable (notes root missing)");
    return { files, errors: errors.sort() };
  }
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw new Error("Notes root must be a real directory");
  const rootReal = await realpath(root);
  const repository = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: root, encoding: "utf8", timeout: 5000 });
  const projectReal = repository.status === 0 ? await realpath(repository.stdout.trim()).catch(() => rootReal) : rootReal;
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
  let archiveSeals: Record<string, string> = {};
  try {
    archiveSeals = await seals(root);
  } catch (error) {
    errors.push(sealName + ": " + (error instanceof Error ? error.message : String(error)));
  }
  for (const [relative, hash] of Object.entries(historicalSeals)) {
    if (archiveSeals[relative] !== hash || files[relative] !== hash) errors.push(relative + ": committed archive is immutable");
  }
  for (const [relative, content] of contents) {
    const [lifecycle = "", category = "", name = ""] = relative.split("/");
    const fail = (message: string): void => { errors.push(relative + ": " + message); };
    if (relative.split("/").length !== 3 || !lifecycles.has(lifecycle) || !classes.has(category) || !/^\d{4}-\d{2}-\d{2}-.+\.md$/.test(name)) {
      fail("expected <lifecycle>/<class>/YYYY-MM-DD-topic.md");
      continue;
    }
    try {
      for (const target of relativeLinks(content)) {
        const resolved = linkPath(path.join(root, relative), target);
        const existing = await realpath(resolved).catch(() => null);
        if (existing === null) fail("missing relative link: " + target);
        else if (!inside(rootReal, existing) && !inside(projectReal, existing)) fail("relative link escapes project root: " + target);
      }
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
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
  }
  for (const relative of Object.keys(archiveSeals)) {
    if (!(relative in files)) errors.push(relative + ": sealed archive missing");
  }
  return { files, errors: errors.sort() };
}

export async function archiveNote(root: string, relative: string): Promise<void> {
  const normalized = relative.split(path.sep).join("/");
  if (!/^implemented\/[^/]+\/\d{4}-\d{2}-\d{2}-.+\.md$/.test(normalized)) throw new Error("Only implemented notes may be archived");
  const rootInfo = await lstat(root);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw new Error("Notes root must be a real directory");
  const lock = path.join(root, ".archive.lock");
  await writeFile(lock, String(process.pid), { flag: "wx", mode: 0o600 }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "EEXIST") throw new Error("Archive operation already in progress; retry after it finishes. After a crash, inspect .archive.lock before removing it.");
    throw error;
  });
  try {
    await archiveLocked(root, normalized);
  } finally {
    await unlink(lock);
  }
}

async function writeSeals(root: string, value: Record<string, string>): Promise<void> {
  const temporary = path.join(root, "archived/.seals." + randomUUID() + ".tmp");
  try {
    await writeFile(temporary, JSON.stringify(value, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    await rename(temporary, path.join(root, sealName));
  } finally {
    await unlink(temporary).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}

async function archiveLocked(root: string, normalized: string): Promise<void> {
  const snapshot = await inspectNotes(root);
  if (snapshot.errors.length > 0) throw new Error(snapshot.errors.join("\n"));
  const requestedIdentity = await realpath(path.join(root, normalized)).catch(() => null);
  if (requestedIdentity !== null) {
    const canonical = await Promise.all(Object.keys(snapshot.files).map(async (name) => [name, await realpath(path.join(root, name))] as const));
    normalized = canonical.find(([, identity]) => identity === requestedIdentity)?.[0] ?? normalized;
  }
  if (!(normalized in snapshot.files)) throw new Error("Note does not exist: " + normalized);
  const source = path.join(root, normalized);
  const sourceIdentity = await realpath(source);
  for (const name of Object.keys(snapshot.files).filter((name) => name !== normalized)) {
    const content = await readFile(path.join(root, name), "utf8");
    for (const target of relativeLinks(content)) {
      const resolved = await realpath(linkPath(path.join(root, name), target)).catch(() => null);
      if (resolved === sourceIdentity) {
        throw new Error("Repair inbound link before archiving: " + name);
      }
    }
  }
  const destination = normalized.replace(/^implemented\//, "archived/");
  const bytes = await readFile(source);
  if (digest(bytes) !== snapshot.files[normalized]) throw new Error("Source changed during archive inspection; retry after reviewing the edit");
  for (const target of relativeLinks(bytes.toString("utf8"))) {
    if (linkPath(source, target) !== linkPath(path.join(root, destination), target)) {
      throw new Error("Repair outbound relative link before archiving: " + target + "; use a path that resolves to the same target from both lifecycle directories");
    }
  }
  const currentSeals = await seals(root);
  if (destination in currentSeals) throw new Error("Archive seal already exists: " + destination);
  await mkdir(path.dirname(path.join(root, destination)), { recursive: true });
  await writeFile(path.join(root, destination), bytes, { flag: "wx" });
  try {
    await writeSeals(root, { ...currentSeals, [destination]: digest(bytes) });
  } catch (error) {
    await unlink(path.join(root, destination));
    throw error;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const root = notesRoot(process.cwd());
    const command = process.argv[2] ?? "verify";
    if (command === "archive") {
      await archiveNote(root, process.argv[3] ?? "");
      process.stdout.write("Archive snapshot sealed; implemented source retained. Review both versions and inbound links before removing the source in the same change.\n");
    }
    else if (command !== "verify") throw new Error("Usage: notes.ts verify | archive implemented/<class>/<note>.md");
    const snapshot = await inspectNotes(root);
    if (snapshot.errors.length > 0) throw new Error(snapshot.errors.join("\n"));
    process.stdout.write("Verified " + Object.keys(snapshot.files).length + " engineering note(s).\n");
  } catch (error) {
    process.stderr.write((error instanceof Error ? error.message : String(error)) + "\n");
    process.exitCode = 1;
  }
}
