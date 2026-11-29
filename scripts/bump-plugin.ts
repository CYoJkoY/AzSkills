#!/usr/bin/env node
/*
 * Bumps one catalog plugin's version without touching the others.
 *
 * The catalog stores an independent semantic version per plugin, so a change to
 * `design` never republishes `engineering`. `package-plugin.ts --refresh`
 * rebuilds the whole catalog; this script rebuilds exactly one plugin and
 * rewrites the two marketplace manifests, which carry no per-plugin version and
 * are therefore idempotent here.
 */

import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import {
  buildPlugin,
  publishClaudeMarketplace,
  publishRepositoryMarketplace,
} from "./package-plugin.ts";
import { writeZip } from "./zip-bundle.ts";
import { errorMessage, isRecord } from "./runtime.ts";
import type { PluginCatalog } from "./types.ts";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalogFile = path.join(repositoryRoot, "catalog", "plugins.json");

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

type Release = "major" | "minor" | "patch";

function nextVersion(current: string, release: Release): string {
  const match = SEMVER.exec(current);
  if (match === null) throw new Error("current version is not semver x.y.z: " + current);
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (release === "major") return major + 1 + ".0.0";
  if (release === "minor") return major + "." + (minor + 1) + ".0";
  return major + "." + minor + "." + (patch + 1);
}

/**
 * Rewrites only the `version` value of one plugin entry, so the committed file
 * keeps its exact formatting and no other entry can move by accident.
 */
function bumpSource(raw: string, id: string, version: string): string {
  const lines = raw.split("\n");
  let inTarget = false;
  let sawId = false;
  let replaced = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (/^\s{4}\{\s*$/.test(line)) {
      inTarget = false;
      continue;
    }
    const idMatch = /^(\s{6})"id":\s*"([^"]*)",\s*$/.exec(line);
    if (idMatch !== null) {
      inTarget = idMatch[2] === id;
      if (inTarget) sawId = true;
      continue;
    }
    if (!inTarget || replaced) continue;
    const versionMatch = /^(\s{6})"version":\s*"[^"]*",\s*$/.exec(line);
    if (versionMatch !== null) {
      lines[index] = versionMatch[1] + '"version": "' + version + '",';
      replaced = true;
    }
  }
  if (!sawId) throw new Error("catalog entry not found: " + id);
  if (!replaced) throw new Error(id + ": catalog entry has no version field");
  return lines.join("\n");
}

function runCheck(script: string): void {
  const result = spawnSync(process.execPath, [path.join(repositoryRoot, "scripts", script)], {
    cwd: repositoryRoot,
    encoding: "utf8",
    timeout: 120000,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.stderr.write(result.stdout);
    process.stderr.write(result.stderr);
    throw new Error(script + " failed; the isolated rebuild is inconsistent");
  }
  process.stdout.write(result.stdout);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    console.log([
      "Usage: node scripts/bump-plugin.ts <plugin-id> <major|minor|patch|x.y.z> [--dry-run] [--no-verify]",
      "",
      "Bumps one catalog entry, rebuilds only that plugin under",
      "dist/azskills-marketplace/plugins/<id> and dist/zips/<id>.zip, then",
      "rewrites both marketplace manifests. Every other plugin keeps its",
      "version, directory, and archive byte for byte.",
      "",
      "  --dry-run    print the version change without writing",
      "  --no-verify  skip check-marketplace and test-package-plugin",
    ].join("\n"));
    return;
  }
  const positional = args.filter((arg) => !arg.startsWith("--"));
  const id = positional[0];
  const requested = positional[1];
  if (id === undefined || requested === undefined) {
    throw new Error("usage: node scripts/bump-plugin.ts <plugin-id> <major|minor|patch|x.y.z>");
  }
  if (requested !== "major" && requested !== "minor" && requested !== "patch" && !SEMVER.test(requested)) {
    throw new Error("release must be major, minor, patch, or an explicit x.y.z version: " + requested);
  }

  const raw = (await readFile(catalogFile, "utf8")).replace(/\r\n/g, "\n");
  const parsed: unknown = JSON.parse(raw);
  if (!isRecord(parsed) || !Array.isArray(parsed.plugins)) throw new Error("catalog/plugins.json is malformed");
  const catalog = parsed as unknown as PluginCatalog;
  const entry = catalog.plugins.find((plugin) => plugin.id === id);
  if (entry === undefined) throw new Error("unknown plugin: " + id);

  const isRelease = requested === "major" || requested === "minor" || requested === "patch";
  const version = isRelease ? nextVersion(entry.version, requested) : requested;
  if (version === entry.version) throw new Error(id + ": version is already " + version);

  const existing = path.join(repositoryRoot, "dist/azskills-marketplace/plugins", id);
  const existingArchive = path.join(repositoryRoot, "dist/zips", id + ".zip");
  const hasBuilt = await readFile(path.join(existing, ".codex-plugin/plugin.json"), "utf8").then(() => true).catch(() => false);
  if (!hasBuilt) {
    throw new Error("dist is missing plugins/" + id + "; run node scripts/package-plugin.ts --refresh first");
  }

  console.log(id + ": " + entry.version + " -> " + version);
  if (args.includes("--dry-run")) return;

  const updated = bumpSource(raw, id, version);

  // Verify the textual edit parses back to exactly the intended catalog before
  // touching the build, so a formatting assumption can never corrupt the file.
  const check: unknown = JSON.parse(updated);
  const expected = {
    ...catalog,
    plugins: catalog.plugins.map((plugin) => (plugin.id === id ? { ...plugin, version } : plugin)),
  };
  if (JSON.stringify(check) !== JSON.stringify(expected)) {
    throw new Error("internal error: catalog rewrite did not produce the expected entry");
  }

  const staging = await mkdtemp(path.join(tmpdir(), "azskills-bump-"));
  let committed = false;
  try {
    // Write the new version first: buildPlugin re-reads catalog/plugins.json to
    // stamp the version into each built manifest, so the catalog must already
    // carry the target version or the rebuilt plugin keeps the old one and
    // check-marketplace reports it as stale.
    await writeFile(catalogFile, updated, "utf8");

    const built = await buildPlugin(repositoryRoot, id, path.join(staging, "plugin"));
    const zip = path.join(staging, "plugin.zip");
    await writeZip(built.directory, zip);

    await rm(existing, { recursive: true, force: true });
    await cp(built.directory, existing, { recursive: true });
    await rm(existingArchive, { force: true });
    await cp(zip, existingArchive);

    const marketplace = path.join(repositoryRoot, "dist/azskills-marketplace");
    await publishRepositoryMarketplace(repositoryRoot, marketplace);
    await publishClaudeMarketplace(repositoryRoot, marketplace);
    committed = true;
  } finally {
    if (!committed) await writeFile(catalogFile, raw, "utf8").catch(() => {});
    await rm(staging, { recursive: true, force: true });
  }

  if (!args.includes("--no-verify")) {
    runCheck("check-marketplace.ts");
    runCheck("test-package-plugin.ts");
  }
  console.log("Bumped " + id + " to " + version + " only; every other plugin is untouched.");
}

main().catch((error: unknown) => {
  console.error("AzSkills plugin bump failed: " + errorMessage(error));
  process.exitCode = 1;
});
