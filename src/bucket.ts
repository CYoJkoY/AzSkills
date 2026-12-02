#!/usr/bin/env node
/*
 * The bucket command group.
 *
 * The bucket stores manifests; `pi` does the installing. Each command therefore
 * either reads a manifest, resolves its upstream version, or hands the pinned
 * source string to `pi`. Nothing here downloads or rewrites upstream code.
 */

import { spawnSync } from "node:child_process";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { BUCKET_DIR, sourceSpec, removeSpec } from "./bucket-manifest.ts";
import type { BucketManifest, BucketSource } from "./bucket-manifest.ts";
import { applyRelease, isNewer, resolveRelease, today } from "./bucket-upstream.ts";
import type { UpstreamRelease } from "./bucket-upstream.ts";
import { errorMessage, isRecord, readJson } from "./runtime.ts";

const root = process.cwd();

/** Where `pi` keeps packages it installed from npm. */
export function piManagedDir(home: string = homedir()): string {
  return path.join(home, ".pi", "agent", "npm");
}

/** The settings file a `pi install` without `--local` writes to. */
export function piSettingsPath(home: string = homedir()): string {
  return path.join(home, ".pi", "agent", "settings.json");
}

export interface BucketEntry {
  manifest: BucketManifest;
  file: string;
}

export async function loadBucket(bucketRoot: string = root): Promise<BucketEntry[]> {
  const directory = path.join(bucketRoot, BUCKET_DIR);
  const names = (await readdir(directory)).filter((name) => name.endsWith(".json")).sort();
  const entries: BucketEntry[] = [];
  for (const name of names) {
    const file = path.join(BUCKET_DIR, name);
    const parsed = await readJson<unknown>(path.join(directory, name));
    entries.push({ manifest: parsed as BucketManifest, file });
  }
  return entries;
}

/** Package declarations from the personal settings file, if it exists. */
export async function readDeclarations(settingsFile: string = piSettingsPath()): Promise<string[]> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(settingsFile, "utf8")) as unknown;
  } catch {
    return [];
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.packages)) {
    return [];
  }
  return parsed.packages.flatMap((item) => {
    if (typeof item === "string") {
      return [item];
    }
    if (isRecord(item) && typeof item.source === "string") {
      return [item.source];
    }
    return [];
  });
}

/** A declaration declares this package when its identity matches, ref aside. */
export function isDeclared(manifest: BucketManifest, declarations: string[]): boolean {
  const identity = sourceIdentity(manifest.source);
  return declarations.some((declaration) => declaredIdentity(declaration) === identity);
}

/** Package identity of a manifest source, with the pinned ref stripped. */
export function sourceIdentity(source: BucketManifest["source"]): string {
  return source.type === "npm" ? "npm:" + source.package : "github.com/" + source.repository.toLowerCase();
}

/**
 * Package identity of a settings declaration. Pi accepts npm specs, `git:`
 * specs, and plain repository URLs, and identifies a git package by its
 * repository rather than the ref, so all three collapse to the same key here.
 */
export function declaredIdentity(declaration: string): string | null {
  const value = declaration.trim();
  if (value === "") {
    return null;
  }
  if (value.startsWith("npm:")) {
    const rest = value.slice(4);
    const at = rest.indexOf("@", rest.startsWith("@") ? 1 : 0);
    return "npm:" + (at === -1 ? rest : rest.slice(0, at));
  }
  let repository = value.replace(/^git:/, "").replace(/^git@/, "");
  // git@github.com:owner/repo and the https:// forms name the same repository.
  repository = repository.replace(/^([\w.-]+):(?!\/\/)/, "$1/").replace(/^https?:\/\//, "");
  const at = repository.indexOf("@", 1);
  if (at !== -1) {
    repository = repository.slice(0, at);
  }
  const match = /^([\w.-]+)\/([\w.-]+)\/([\w.-]+)$/.exec(repository.replace(/\.git$/, "").replace(/\/+$/, ""));
  return match === null ? null : (match[1] + "/" + match[2] + "/" + match[3]).toLowerCase();
}

function requireEntry(entries: BucketEntry[], id: string | undefined): BucketEntry {
  const ids = entries.map((entry) => entry.manifest.id).join(", ");
  if (id === undefined) {
    throw new Error("expected a package id. Known ids: " + ids);
  }
  const entry = entries.find((candidate) => candidate.manifest.id === id);
  if (entry === undefined) {
    throw new Error("unknown package " + JSON.stringify(id) + ". Known ids: " + ids);
  }
  return entry;
}

function runPi(args: string[], dryRun: boolean): void {
  const command = "pi " + args.join(" ");
  if (dryRun) {
    console.log("would run: " + command);
    return;
  }
  const result = spawnSync("pi", args, { stdio: "inherit", shell: process.platform === "win32" });
  if (result.error !== undefined && result.error !== null) {
    throw new Error("cannot run pi: " + result.error.message + ". Is the pi CLI on PATH?");
  }
  if (result.status !== 0) {
    throw new Error(command + " exited with status " + String(result.status));
  }
}

function hasFlag(args: string[], flag: string): boolean {
  return args.includes(flag);
}

/**
 * `pi install` writes the personal settings file unless `--local` is passed, in
 * which case the declaration lands in the project's `.pi/settings.json`. The
 * bucket forwards the flag so a project can pin a package without editing the
 * user's global configuration.
 */
function scopeFlag(args: string[]): string[] {
  return hasFlag(args, "--local") ? ["--local"] : [];
}

async function commandList(args: string[]): Promise<void> {
  const entries = await loadBucket();
  const declarations = await readDeclarations();
  const rows = entries.map((entry) => ({
    id: entry.manifest.id,
    version: entry.manifest.source.version,
    type: entry.manifest.source.type,
    provides: entry.manifest.provides.join(", "),
    state: isDeclared(entry.manifest, declarations) ? "configured" : "-",
  }));
  const width = (key: "id" | "version"): number => Math.max(...rows.map((row) => row[key].length), key.length);
  const idWidth = width("id");
  const versionWidth = width("version");
  console.log(["id".padEnd(idWidth), "version".padEnd(versionWidth), "type".padEnd(4), "state".padEnd(10), "provides"].join("  "));
  for (const row of rows) {
    console.log(
      [row.id.padEnd(idWidth), row.version.padEnd(versionWidth), row.type.padEnd(4), row.state.padEnd(10), row.provides].join("  "),
    );
  }
  console.log("\n" + rows.length + " packages. Install with: node src/bucket.ts install <id>");
}

async function commandInfo(args: string[]): Promise<void> {
  const entries = await loadBucket();
  const { manifest, file } = requireEntry(entries, args[0]);
  const declarations = await readDeclarations();
  const source = manifest.source;
  console.log(manifest.id + "  (" + manifest.displayName + ")");
  console.log("  " + manifest.description);
  console.log("  manifest:   " + file);
  console.log("  source:     " + (source.type === "npm" ? "npm " + source.package : "git " + source.repository));
  console.log("  version:    " + source.version);
  if (source.type === "npm") {
    console.log("  tarball:    " + source.tarball);
    console.log("  integrity:  " + source.integrity);
  } else {
    console.log("  ref:        " + source.ref);
    console.log("  commit:     " + source.commit);
  }
  console.log("  provides:   " + manifest.provides.join(", "));
  console.log("  license:    " + manifest.license);
  console.log("  upstream:   " + manifest.upstream);
  console.log("  verified:   " + manifest.verifiedAt);
  console.log("  install:    pi install " + manifest.install.spec);
  console.log("  managed at: " + piManagedDir());
  console.log("  configured: " + (isDeclared(manifest, declarations) ? "yes (" + piSettingsPath() + ")" : "no"));
  if (manifest.notes !== "") {
    console.log("  notes:      " + manifest.notes);
  }
}

async function commandInstall(args: string[]): Promise<void> {
  const sources = await loadBucket();
  const { manifest } = requireEntry(sources, args.filter((arg) => !arg.startsWith("--"))[0]);
  const scope = scopeFlag(args);
  runPi(["install", sourceSpec(manifest.source), ...scope], hasFlag(args, "--dry-run"));
  if (!hasFlag(args, "--dry-run")) {
    console.log(
      manifest.id +
        " is installed at " +
        manifest.source.version +
        " (" +
        (scope.length > 0 ? "project declaration in .pi/settings.json" : "personal declaration in " + piSettingsPath()) +
        ")",
    );
  }
}

async function commandRemove(args: string[]): Promise<void> {
  const entries = await loadBucket();
  const { manifest } = requireEntry(entries, args.filter((arg) => !arg.startsWith("--"))[0]);
  runPi(["remove", removeSpec(manifest.source), ...scopeFlag(args)], hasFlag(args, "--dry-run"));
}

export interface UpdateOptions {
  dryRun: boolean;
  /** Manifest files are written relative to this directory. */
  bucketRoot?: string;
  today?: string;
  resolve?: (source: BucketSource) => Promise<UpstreamRelease>;
  write?: (file: string, text: string) => Promise<void>;
}

export interface UpdateResult {
  /** Human-readable lines, in resolution order. */
  lines: string[];
  moved: BucketManifest[];
  failures: string[];
}

/**
 * Resolve each manifest's upstream and rewrite it when a newer stable release
 * exists. A dry run resolves exactly the same way and writes nothing, so the
 * preview and the real run can never disagree about which packages moved.
 */
export async function updateBucket(entries: BucketEntry[], options: UpdateOptions): Promise<UpdateResult> {
  const resolve = options.resolve ?? resolveRelease;
  const bucketRoot = options.bucketRoot ?? root;
  const write = options.write ?? ((file: string, text: string) => writeFile(path.join(bucketRoot, file), text, "utf8"));
  const date = options.today ?? today();
  const result: UpdateResult = { lines: [], moved: [], failures: [] };

  for (const { manifest, file } of entries) {
    try {
      const release = await resolve(manifest.source);
      if (!isNewer(release.version, manifest.source.version)) {
        result.lines.push(manifest.id + " " + manifest.source.version + " is current");
        continue;
      }
      const updated = applyRelease(manifest, release, date);
      result.lines.push(manifest.id + " " + manifest.source.version + " -> " + updated.source.version);
      result.moved.push(updated);
      if (!options.dryRun) {
        await write(file, JSON.stringify(updated, null, 2) + "\n");
      }
    } catch (error) {
      result.failures.push(manifest.id + ": " + errorMessage(error));
    }
  }
  return result;
}

async function commandUpdate(args: string[]): Promise<void> {
  const dryRun = hasFlag(args, "--dry-run");
  const requested = args.filter((arg) => !arg.startsWith("--"))[0];
  const entries = await loadBucket();
  const targets = requested === undefined ? entries : [requireEntry(entries, requested)];
  const result = await updateBucket(targets, { dryRun });
  for (const line of result.lines) {
    console.log(line);
  }
  for (const failure of result.failures) {
    console.error("error: " + failure);
  }
  const summary = dryRun ? "would update " : "updated ";
  console.log(
    summary + result.moved.length + " of " + targets.length + " package(s)" + (result.failures.length > 0 ? ", " + result.failures.length + " failed" : ""),
  );
  if (result.failures.length > 0) {
    process.exitCode = 1;
  }
}

async function commandCheck(args: string[]): Promise<void> {
  const entries = await loadBucket();
  let behind = 0;
  const failures: string[] = [];
  for (const entry of entries) {
    try {
      const release = await resolveRelease(entry.manifest.source);
      if (isNewer(release.version, entry.manifest.source.version)) {
        console.log("behind: " + entry.manifest.id + " " + entry.manifest.source.version + " < " + release.version);
        behind += 1;
      } else {
        console.log("current: " + entry.manifest.id + " " + entry.manifest.source.version);
      }
    } catch (error) {
      failures.push(entry.manifest.id + ": " + errorMessage(error));
    }
  }
  for (const failure of failures) {
    console.error("error: " + failure);
  }
  if (failures.length > 0 || behind > 0) {
    process.exitCode = 1;
  }
}

const usage = [
  "Usage: node src/bucket.ts <command> [id] [--dry-run]",
  "",
  "  list                 every bucket package with its pinned version and state",
  "  info <id>            manifest details and the pi install spec",
  "  install <id>         run pi install with the pinned source (--local keeps it in the project)",
  "  update [id]          resolve upstream versions and rewrite manifests (--dry-run to preview)",
  "  remove <id>          run pi remove for the package identity (--local for a project declaration)",
  "  check                report packages whose upstream moved (exit 1 when behind)",
].join("\n");

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  const commands: Record<string, (rest: string[]) => Promise<void>> = {
    list: commandList,
    info: commandInfo,
    install: commandInstall,
    update: commandUpdate,
    remove: commandRemove,
    check: commandCheck,
  };
  const handler = commands[command ?? ""];
  if (handler === undefined) {
    console.error(usage);
    process.exit(1);
  }
  try {
    await handler(args);
  } catch (error) {
    console.error("error: " + errorMessage(error));
    process.exit(1);
  }
}

const invokedPath = process.argv[1];
if (invokedPath !== undefined && path.resolve(invokedPath) === fileURLToPath(import.meta.url)) {
  await main();
}