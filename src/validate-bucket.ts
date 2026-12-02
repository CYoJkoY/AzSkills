#!/usr/bin/env node
/*
 * AzSkills bucket validator.
 *
 * The bucket points at third-party Pi packages; it never carries their source.
 * This validator holds that line: every manifest must match the schema, name its
 * own file, keep a pinned version with integrity data, and stay out of the id
 * space the plugin catalog and the module registry already occupy.
 */

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { BUCKET_DIR, sourceSpec, validateBucketManifest } from "./bucket-manifest.ts";
import type { BucketManifest } from "./bucket-manifest.ts";
import { errorMessage, isRecord } from "./runtime.ts";
import type { PluginCatalog, SkillCatalog } from "./types.ts";

const root = process.cwd();

const errors: string[] = [];
const fail = (message: string): void => {
  errors.push(message);
};

async function readJsonFile(file: string): Promise<unknown> {
  return JSON.parse(await readFile(file, "utf8")) as unknown;
}

async function main(): Promise<void> {
  const bucketDir = path.join(root, BUCKET_DIR);
  let entries: string[];
  try {
    entries = await readdir(bucketDir);
  } catch (error) {
    console.error("Cannot read " + BUCKET_DIR + "/: " + errorMessage(error));
    process.exit(1);
  }

  // The bucket is manifests only. A source tree here would vendor upstream code.
  for (const entry of entries) {
    if (!entry.endsWith(".json")) {
      fail(BUCKET_DIR + "/" + entry + ": the bucket holds manifests only, not source");
    }
  }

  let catalog: PluginCatalog;
  let registry: SkillCatalog;
  try {
    const rawCatalog = await readJsonFile(path.join(root, "tools", "catalog", "plugins.json"));
    if (!isRecord(rawCatalog) || !Array.isArray(rawCatalog.plugins)) {
      throw new Error("tools/catalog/plugins.json: expected a plugins array");
    }
    catalog = rawCatalog as unknown as PluginCatalog;
    registry = (await readJsonFile(path.join(root, "skills.json"))) as SkillCatalog;
  } catch (error) {
    console.error("Cannot read catalog inputs: " + errorMessage(error));
    process.exit(1);
  }

  const reserved = new Map<string, string>();
  for (const plugin of catalog.plugins) {
    reserved.set(plugin.id, "plugin catalog");
  }
  for (const module of registry.modules ?? []) {
    reserved.set(module.id, "module registry");
  }
  for (const alias of registry.aliases ?? []) {
    reserved.set(alias.id, "module alias");
  }
  reserved.set(registry.entry.id, "catalog entry");

  const manifests: BucketManifest[] = [];
  const ids = new Map<string, string>();
  for (const entry of entries.filter((name) => name.endsWith(".json")).sort()) {
    const file = BUCKET_DIR + "/" + entry;
    let parsed: unknown;
    try {
      parsed = await readJsonFile(path.join(bucketDir, entry));
    } catch (error) {
      fail(file + ": cannot parse JSON: " + errorMessage(error));
      continue;
    }
    for (const problem of validateBucketManifest(parsed)) {
      fail(file + ": " + problem);
    }
    if (!isRecord(parsed) || typeof parsed.id !== "string") {
      continue;
    }
    const expectedFile = parsed.id + ".json";
    if (entry !== expectedFile) {
      fail(file + ": file name must match the manifest id (" + expectedFile + ")");
    }
    if (ids.has(parsed.id)) {
      fail(file + ": duplicate bucket id " + parsed.id + " (also " + ids.get(parsed.id) + ")");
    }
    ids.set(parsed.id, file);
    const owner = reserved.get(parsed.id);
    if (owner !== undefined) {
      fail(file + ": id " + parsed.id + " is already used by the " + owner);
    }
    if (validateBucketManifest(parsed).length === 0) {
      manifests.push(parsed as unknown as BucketManifest);
    }
  }

  if (manifests.length === 0) {
    fail(BUCKET_DIR + "/: no manifests found");
  }

  if (errors.length > 0) {
    for (const error of errors) {
      console.error("error: " + error);
    }
    console.error("Bucket validation failed: " + errors.length + " problem(s).");
    process.exit(1);
  }

  const pinned = manifests.filter((manifest) => manifest.source.type === "npm").length;
  console.log(
    "Bucket passed: " + manifests.length + " pinned packages (" + pinned + " npm, " + (manifests.length - pinned) + " git).",
  );
  for (const manifest of manifests) {
    console.log("  " + manifest.id + " -> " + sourceSpec(manifest.source));
  }
}

await main();
