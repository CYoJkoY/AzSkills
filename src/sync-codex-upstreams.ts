import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

interface Policy {
  id: string;
  repository: string;
  branch: string;
  seed: string;
  payload: Record<string, string>;
  guard: string[];
  namespace: RegExp;
  python?: boolean;
}

export const policies: Policy[] = [
  {
    id: "context-mode", repository: "mksglu/context-mode", branch: "main",
    seed: "3c6aebe41a73ab8ac1ff52a69508e4b8f3b93ccd",
    payload: Object.fromEntries(["LICENSE", "server.mjs", "hook.mjs", "cli.mjs", "run.mjs", "search.mjs"].map(
      (name) => [`plugins/claude-code/${name}`, `upstream/${name}`])),
    guard: ["plugins/claude-code/.codex-plugin/plugin.json", "plugins/claude-code/.codex-plugin/hooks.json",
      "plugins/claude-code/.codex-plugin/mcp.json", "plugins/claude-code/hooks/codex.json",
      "plugins/claude-code/package.json"],
    namespace: /^plugins\/claude-code\/(?:\.codex-plugin\/|codex\/|.*(?:license|notice))/i,
  },
  {
    id: "rtk", repository: "rtk-ai/rtk", branch: "develop",
    seed: "a73d9bb7546d175c1fcf2cf3bc9a0dd3e1bd6caa",
    payload: {}, guard: ["LICENSE", "hooks/codex/README.md", "src/hooks/init/codex.rs", "tests/init_codex_uninstall_test.rs"],
    namespace: /(?:codex|(?:^|\/)(?:license|notice)[^/]*$)/i,
  },
  {
    id: "tokeneconomizer", repository: "microsoft/TokenEconomizer", branch: "main",
    seed: "7cdeb264383e9600445b1d86a6d5a4304a540ead",
    payload: { LICENSE: "upstream/LICENSE" },
    guard: ["plugin/.codex-plugin/plugin.json", "plugin/hooks/codex-hooks.json", "plugin/lib/tokeneconomizer", "scripts/build_plugin.py", "pyproject.toml"],
    namespace: /^(?:tokeneconomizer\/|plugin\/(?:\.codex-plugin\/|codex-skills\/|hooks\/codex|lib\/|scripts\/te)|(?:license|notice)[^/]*$)/i,
    python: true,
  },
];

type Entry = { path: string; sha: string; mode: string; type: string; size?: number };
type Tree = { truncated: boolean; tree: Entry[] };
type Locked = { source: string; destination?: string; sha: string; mode: string; review: boolean };
export type Snapshot = { repository: string; branch: string; revision: string; files: Locked[] };
const lockPath = "upstream/UPSTREAM.json";
const executable = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const rev = /^[a-f0-9]{40}$/;
const filename = /^(?!.*(?:^|\/)\.{1,2}(?:\/|$))[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*$/;

export function inventory(policy: Policy, revision: string, tree: Tree): Snapshot {
  if (!rev.test(revision) || tree.truncated !== false) throw new Error(`${policy.id}: invalid revision or truncated tree`);
  const exact = new Set([...Object.keys(policy.payload), ...policy.guard]);
  const files: Locked[] = [];
  const names = new Set<string>();
  for (const entry of tree.tree) {
    if (entry.type === "tree" || (!exact.has(entry.path) && !policy.namespace.test(entry.path))) continue;
    const name = entry.path.toLowerCase();
    if (!filename.test(entry.path) || names.has(name) || !rev.test(entry.sha) || entry.type !== "blob" ||
      !(["100644", "100755"].includes(entry.mode) || (entry.mode === "120000" && entry.path === "plugin/lib/tokeneconomizer")) ||
      !Number.isSafeInteger(entry.size) || entry.size! < 0 || entry.size! > 6 * 1024 * 1024) {
      throw new Error(`${policy.id}: unsupported upstream path, blob, or mode: ${entry.path}`);
    }
    names.add(name);
    exact.delete(entry.path);
    const destination = policy.payload[entry.path] ??
      (policy.python && /^tokeneconomizer\/(?:[\w-]+\/)*[\w-]+\.(?:py|json)$/.test(entry.path) ? `lib/${entry.path}` : undefined);
    files.push({ source: entry.path, ...(destination ? { destination } : {}), sha: entry.sha, mode: entry.mode,
      review: !destination || /(?:^|\/)(?:license|notice)/i.test(entry.path) });
  }
  if (exact.size) throw new Error(`${policy.id}: expected paths missing: ${[...exact].join(", ")}`);
  files.sort((left, right) => left.source < right.source ? -1 : left.source > right.source ? 1 : 0);
  return { repository: policy.repository, branch: policy.branch, revision, files };
}

export function changes(previous: Snapshot, next: Snapshot): Locked[] {
  if (previous.repository !== next.repository || previous.branch !== next.branch || !rev.test(previous.revision)) {
    throw new Error(`${next.repository}: invalid upstream lock identity`);
  }
  const bySource = new Map(previous.files.map((entry) => [entry.source, entry]));
  const payload: Locked[] = [];
  const drift: string[] = [];
  for (const entry of next.files) {
    const old = bySource.get(entry.source);
    bySource.delete(entry.source);
    if (!old || old.mode !== entry.mode || old.destination !== entry.destination || old.review !== entry.review ||
      (entry.review && old.sha !== entry.sha)) drift.push(entry.source);
    else if (old.sha !== entry.sha) payload.push(entry);
  }
  drift.push(...bySource.keys());
  if (previous.files.length !== new Set(previous.files.map((entry) => entry.source.toLowerCase())).size || drift.length) {
    throw new Error(`${next.repository}: upstream drift requires review: ${drift.join(", ")}`);
  }
  return payload;
}

export function blobId(content: Buffer): string {
  return createHash("sha1").update(`blob ${content.length}\0`).update(content).digest("hex");
}

async function gh<T>(endpoint: string): Promise<T> {
  const { stdout } = await executable("gh", ["api", endpoint], { maxBuffer: 12 * 1024 * 1024, timeout: 45_000 }).catch(() => {
    throw new Error(`GitHub CLI failed or timed out: ${endpoint}`);
  });
  return JSON.parse(stdout) as T;
}

async function download(repository: string, entry: Locked): Promise<Buffer> {
  const { stdout: bytes } = await executable("gh", ["api", `repos/${repository}/git/blobs/${entry.sha}`,
    "-H", "Accept: application/vnd.github.raw+json"], { encoding: "buffer", maxBuffer: 7 * 1024 * 1024, timeout: 120_000 }).catch(() => {
    throw new Error(`GitHub CLI could not download ${repository}:${entry.source}`);
  });
  if (blobId(bytes) !== entry.sha) throw new Error(`${entry.source}: Git blob mismatch`);
  return bytes;
}

async function optionalStat(file: string) {
  return lstat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
}

export async function verifyPayload(directory: string, snapshot: Snapshot): Promise<void> {
  const expected = new Set(snapshot.files.flatMap((entry) => entry.destination ? [entry.destination] : []));
  expected.add(lockPath);
  async function visit(relative: string): Promise<void> {
    const absolute = path.join(directory, relative);
    const stat = await optionalStat(absolute);
    if (!stat) return;
    if (stat.isDirectory()) {
      for (const child of await readdir(absolute)) await visit(`${relative}/${child}`);
    } else if (!stat.isFile() || !expected.delete(relative)) throw new Error(`unexpected vendored path: ${absolute}`);
  }
  for (const prefix of ["upstream", "lib"]) await visit(prefix);
  if (expected.size) throw new Error(`missing vendored paths: ${[...expected].join(", ")}`);
  for (const entry of snapshot.files) {
    if (entry.destination && blobId(await readFile(path.join(directory, entry.destination))) !== entry.sha) {
      throw new Error(`local vendored blob differs: ${entry.destination}`);
    }
  }
}

export async function sync(output: string, seed: boolean): Promise<void> {
  const destination = path.resolve(output);
  if (await optionalStat(destination)) throw new Error("Choose a fresh candidate output directory");
  const candidates = await Promise.all(policies.map(async (policy) => {
    const directory = path.join(root, "plugins", policy.id);
    const lock = path.join(directory, lockPath);
    let previous: Snapshot | undefined;
    if (seed) {
      if (await optionalStat(lock)) throw new Error(`${policy.id}: refusing to replace an existing lock`);
    } else {
      previous = JSON.parse(await readFile(lock, "utf8")) as Snapshot;
      await verifyPayload(directory, previous);
    }
    const revision = seed ? policy.seed :
      (await gh<{ object: { sha: string } }>(`repos/${policy.repository}/git/ref/heads/${policy.branch}`)).object.sha;
    if (!rev.test(revision)) throw new Error(`${policy.id}: invalid revision`);
    const tree = await gh<Tree>(`repos/${policy.repository}/git/trees/${revision}?recursive=1`);
    const next = inventory(policy, revision, tree);
    const updated = previous ? changes(previous, next) : next.files.filter((file) => file.destination);
    return { policy, next, updated, previous };
  }));
  await mkdir(destination);
  const report = [];
  for (const { policy, next, updated, previous } of candidates) {
    report.push({ id: policy.id, repository: policy.repository, from: previous?.revision ?? null,
      to: next.revision, updated: updated.map((entry) => entry.source) });
    if (!seed && !updated.length) continue;
    const plugin = path.join(destination, "plugins", policy.id);
    for (let offset = 0; offset < updated.length; offset += 5) {
      const batch = await Promise.allSettled(updated.slice(offset, offset + 5).map(async (entry) => {
        const target = path.join(plugin, entry.destination!);
        const bytes = await download(policy.repository, entry);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, bytes, { flag: "wx" });
      }));
      const failed = batch.find((result) => result.status === "rejected");
      if (failed) throw failed.reason;
    }
    const lock = path.join(plugin, lockPath);
    await mkdir(path.dirname(lock), { recursive: true });
    await writeFile(lock, JSON.stringify(next, null, 2) + "\n", { flag: "wx" });
  }
  await writeFile(path.join(destination, "report.json"), JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
  console.log(JSON.stringify(report, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const seed = args[0] === "--seed";
  const required = seed ? args.slice(1) : args;
  if (required.length !== 2 || required[0] !== "--output" || !required[1]) {
    throw new Error("Usage: node src/sync-codex-upstreams.ts [--seed] --output <fresh directory>");
  }
  await sync(required[1], seed);
}
