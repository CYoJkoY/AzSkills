/*
 * Bucket audit: which pinned third-party Pi packages this session can actually use.
 *
 * The bucket pins nine packages, and `pi` loads them from its own directories
 * under the Pi home. A pin is only useful when both halves are in place: the
 * declaration in a settings file, and the installed package on disk. This module
 * compares the three sides — manifest, declaration, installed tree — and reports
 * one state per pin. It is read-only: it never installs, and it never writes a
 * settings file.
 *
 * The rules live here, apart from the Pi extension that prints the answer, so the
 * comparison is testable without a Pi session and the notice has one source.
 */

import { readFileSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  assertBucketManifest,
  declarationSources,
  declaredIdentity,
  sourceIdentity,
} from "./bucket-manifest.ts";
import type { BucketManifest } from "./bucket-manifest.ts";

/**
 * What a pin looks like from inside a session.
 *
 * `installed` needs no action, `declared-missing` has the declaration but not the
 * package, and `undeclared` has neither. The last two need the same command, but
 * they need different words: one is an install that did not land, the other is a
 * package the user never asked for.
 */
export type BucketState = "installed" | "declared-missing" | "undeclared";

export interface BucketAuditRow {
  readonly id: string;
  readonly displayName: string;
  readonly identity: string;
  /** The exact string handed to `pi install`. */
  readonly spec: string;
  readonly state: BucketState;
}

/** The directories the audit reads. Every field is overridable so a test needs no real Pi home. */
export interface BucketAuditLocations {
  /** Directory holding `<id>.json` manifests. */
  readonly bucketDir: string;
  /** Settings files to read declarations from, in the order Pi applies them. */
  readonly settingsFiles: readonly string[];
  /** Pi home: `~/.pi/agent` on a normal install. */
  readonly piHome: string;
}

export const PI_HOME = path.join(".pi", "agent");

/** The personal settings file `pi install` writes to. */
export function personalSettings(home: string = os.homedir()): string {
  return path.join(home, PI_HOME, "settings.json");
}

/** The project settings file `pi install --local` writes to. */
export function projectSettings(projectDir: string): string {
  return path.join(projectDir, ".pi", "settings.json");
}

function readJsonFile(file: string): unknown {
  return JSON.parse(readFileSync(file, "utf8")) as unknown;
}

function directoryNames(directory: string): string[] {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

/**
 * Package identities Pi has installed under its home.
 *
 * Pi keeps npm packages below `npm/node_modules` and git packages below
 * `git/<host>/<owner>/<repo>`, which is the layout identity keys already use, so
 * both halves compare as plain strings. A missing directory is an empty set: an
 * uninstalled Pi home is the case this audit exists to report.
 */
export function installedIdentities(piHome: string): Set<string> {
  const identities = new Set<string>();
  const npmRoot = path.join(piHome, "npm", "node_modules");
  for (const name of directoryNames(npmRoot)) {
    if (!name.startsWith("@")) {
      identities.add("npm:" + name);
      continue;
    }
    // A scoped name is two path segments, and the scope alone is not a package.
    for (const child of directoryNames(path.join(npmRoot, name))) {
      identities.add("npm:" + name + "/" + child);
    }
  }
  const gitRoot = path.join(piHome, "git");
  for (const host of directoryNames(gitRoot)) {
    for (const owner of directoryNames(path.join(gitRoot, host))) {
      for (const repository of directoryNames(path.join(gitRoot, host, owner))) {
        identities.add((host + "/" + owner + "/" + repository).toLowerCase());
      }
    }
  }
  return identities;
}

/** Declarations from every settings file that exists; a missing file declares nothing. */
export function readDeclarationsFrom(settingsFiles: readonly string[]): string[] {
  const declarations: string[] = [];
  for (const file of settingsFiles) {
    let parsed: unknown;
    try {
      parsed = readJsonFile(file);
    } catch {
      continue;
    }
    for (const declaration of declarationSources(parsed)) {
      if (!declarations.includes(declaration)) {
        declarations.push(declaration);
      }
    }
  }
  return declarations;
}

/** Read the manifests a package ships. A broken manifest is reported, never fatal. */
export function readManifests(bucketDir: string): { manifests: BucketManifest[]; unreadable: string[] } {
  let names: string[];
  try {
    names = readdirSync(bucketDir).filter((name) => name.endsWith(".json")).sort();
  } catch {
    return { manifests: [], unreadable: [bucketDir + ": not readable"] };
  }
  const manifests: BucketManifest[] = [];
  const unreadable: string[] = [];
  for (const name of names) {
    try {
      manifests.push(assertBucketManifest(readJsonFile(path.join(bucketDir, name)), name));
    } catch (error) {
      const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);
      unreadable.push(name + ": " + reason);
    }
  }
  return { manifests, unreadable };
}

/**
 * Compare manifests, declarations and the installed tree.
 *
 * A declaration without a package usually means `pi` failed to install at startup,
 * and Pi already warns about that in its own voice. This audit answers the
 * question Pi does not: is the whole pinned set here at all.
 */
export function auditBucket(
  manifests: readonly BucketManifest[],
  declarations: readonly string[],
  installed: ReadonlySet<string>,
): BucketAuditRow[] {
  const declared = new Set(
    declarations.map((declaration) => declaredIdentity(declaration)).filter((identity) => identity !== null),
  );
  return manifests.map((manifest) => {
    const identity = sourceIdentity(manifest.source);
    const state: BucketState = installed.has(identity)
      ? "installed"
      : declared.has(identity)
        ? "declared-missing"
        : "undeclared";
    return {
      id: manifest.id,
      displayName: manifest.displayName,
      identity,
      spec: manifest.install.spec,
      state,
    };
  });
}

/**
 * The one notice a session needs, or `null` when every pin is installed.
 *
 * The caller decides how to show it; keeping the wording here means the Pi
 * extension, the tests and any future host print the same sentences.
 */
export function auditNotice(rows: readonly BucketAuditRow[], unreadable: readonly string[] = []): string | null {
  const missing = rows.filter((row) => row.state !== "installed");
  if (missing.length === 0 && unreadable.length === 0) {
    return null;
  }
  const lines: string[] = [];
  if (missing.length > 0) {
    lines.push(
      "AzSkills bucket check: " +
        missing.length +
        " of " +
        rows.length +
        " pinned third-party Pi packages are not installed in this session.",
      "",
    );
    for (const row of missing) {
      lines.push(
        "- " +
          row.id +
          " (" +
          row.spec +
          ") — " +
          (row.state === "declared-missing"
            ? "declared in a settings file but not installed"
            : "not declared in a settings file") +
          ". Install: pi install " +
          row.spec,
      );
    }
    lines.push(
      "",
      "Add `-l` to declare it in `.pi/settings.json` instead of the user settings.",
      "The repository equivalent is `node src/bucket.ts install <id>`; `node src/bucket.ts list` shows every pin and whether Pi already declares it.",
    );
  }
  if (unreadable.length > 0) {
    lines.push(
      "",
      "The packaged bucket could not be read in full: " +
        unreadable.join("; ") +
        ". Reinstall the AzSkills Pi package to restore it.",
    );
  }
  return lines.join("\n");
}

/** Audit the bucket as it lies on disk, and return the notice to show. */
export function bucketAuditNotice(locations: BucketAuditLocations): string | null {
  const { manifests, unreadable } = readManifests(locations.bucketDir);
  const declarations = readDeclarationsFrom(locations.settingsFiles);
  const installed = installedIdentities(locations.piHome);
  return auditNotice(auditBucket(manifests, declarations, installed), unreadable);
}
