/*
 * Bucket manifest schema.
 *
 * A bucket entry names one third-party Pi package, the exact upstream release
 * it pins, and the `pi install` source string derived from that release. The
 * parser below is shared by the validator, the `bucket` command, and the tests
 * so all three agree on what a manifest may contain.
 */

import { isRecord } from "./runtime.ts";

export const BUCKET_DIR = "bucket";

export type BucketSourceType = "npm" | "git";
export type BucketProvides = "extensions" | "skills" | "prompts" | "themes" | "mcp";

/**
 * What a pin is for, so a reader can narrow a long list to the part they want.
 * The vocabulary is closed because the panel renders one tab per value and a typo
 * would otherwise become an empty tab.
 */
export type BucketCategory = "code" | "context" | "guard" | "reference" | "web" | "workflow";

export interface NpmSource {
  type: "npm";
  package: string;
  version: string;
  tarball: string;
  integrity: string;
}

export interface GitSource {
  type: "git";
  repository: string;
  version: string;
  ref: string;
  commit: string;
}

export type BucketSource = NpmSource | GitSource;

export interface BucketManifest {
  schemaVersion: 1;
  id: string;
  displayName: string;
  description: string;
  source: BucketSource;
  install: { command: string; spec: string };
  provides: BucketProvides[];
  category: BucketCategory;
  license: string;
  upstream: string;
  verifiedAt: string;
  notes: string;
}

const PROVIDES: readonly BucketProvides[] = ["extensions", "skills", "prompts", "themes", "mcp"];
export const BUCKET_CATEGORIES: readonly BucketCategory[] = ["code", "context", "guard", "reference", "web", "workflow"];
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SEMVER = /^\d+\.\d+\.\d+$/;
const NPM_NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const GITHUB_REPO = /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/;
const COMMIT = /^[0-9a-f]{40}$/;
const SRI = /^sha512-[A-Za-z0-9+/]+={0,2}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ASCII_ONLY = /^[\x00-\x7F]*$/;
const SPDX = /^[A-Za-z0-9.+-]+$/;

export const kebabId = (value: string): boolean => KEBAB.test(value);
export const semver = (value: string): boolean => SEMVER.test(value);

/** The exact string handed to `pi install` for a pinned source. */
export function sourceSpec(source: BucketSource): string {
  if (source.type === "npm") {
    return "npm:" + source.package + "@" + source.version;
  }
  return "git:github.com/" + source.repository + "@" + source.commit;
}

/** The source string `pi remove` accepts; identity without the pinned ref. */
export function removeSpec(source: BucketSource): string {
  if (source.type === "npm") {
    return "npm:" + source.package;
  }
  return "git:github.com/" + source.repository;
}

/**
 * Package identity of a manifest source, with the pinned ref stripped.
 *
 * Pi identifies an npm package by name and a git package by repository URL, so
 * two declarations that differ only by version or ref name one installed package.
 * The audit and the `bucket` command both compare against this key.
 */
export function sourceIdentity(source: BucketSource): string {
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

/**
 * The package declarations a settings file carries.
 *
 * Pi accepts a plain source string or an object that also narrows which
 * resources load; only the source string names the package, so both shapes
 * collapse to it here.
 */
export function declarationSources(settings: unknown): string[] {
  if (!isRecord(settings) || !Array.isArray(settings.packages)) {
    return [];
  }
  return settings.packages.flatMap((item) => {
    if (typeof item === "string") {
      return [item];
    }
    if (isRecord(item) && typeof item.source === "string") {
      return [item.source];
    }
    return [];
  });
}

function checkSource(value: unknown, fail: (message: string) => void): BucketSource | null {
  if (!isRecord(value)) {
    fail("source: expected an object");
    return null;
  }
  if (value.type !== "npm" && value.type !== "git") {
    fail("source.type: expected npm or git");
    return null;
  }
  if (typeof value.version !== "string" || !SEMVER.test(value.version)) {
    fail("source.version: expected an exact x.y.z version, got " + JSON.stringify(value.version));
  }
  if (value.type === "npm") {
    if (typeof value.package !== "string" || !NPM_NAME.test(value.package)) {
      fail("source.package: expected an npm package name, got " + JSON.stringify(value.package));
    }
    if (typeof value.tarball !== "string" || !/^https:\/\/[^\s]+\.tgz$/.test(value.tarball)) {
      fail("source.tarball: expected an https .tgz URL, got " + JSON.stringify(value.tarball));
    }
    if (typeof value.integrity !== "string" || !SRI.test(value.integrity)) {
      fail("source.integrity: expected a sha512 SRI digest, got " + JSON.stringify(value.integrity));
    }
  } else {
    if (typeof value.repository !== "string" || !GITHUB_REPO.test(value.repository)) {
      fail("source.repository: expected owner/repo, got " + JSON.stringify(value.repository));
    }
    if (typeof value.ref !== "string" || value.ref.trim() === "") {
      fail("source.ref: expected the tag the version came from");
    }
    if (typeof value.commit !== "string" || !COMMIT.test(value.commit)) {
      fail("source.commit: expected a full 40-character commit hash, got " + JSON.stringify(value.commit));
    }
  }
  return value as unknown as BucketSource;
}

/**
 * Validate a parsed manifest. Returns every problem found instead of throwing
 * on the first, so a broken entry reports its whole list at once.
 */
export function validateBucketManifest(value: unknown): string[] {
  const errors: string[] = [];
  const fail = (message: string): void => {
    errors.push(message);
  };
  if (!isRecord(value)) {
    return ["manifest: expected a JSON object"];
  }
  if (value.schemaVersion !== 1) {
    fail("schemaVersion: expected 1");
  }
  if (typeof value.id !== "string" || !KEBAB.test(value.id)) {
    fail("id: expected a kebab-case identifier, got " + JSON.stringify(value.id));
  }
  if (typeof value.displayName !== "string" || value.displayName.trim() === "") {
    fail("displayName: required");
  }
  if (typeof value.description !== "string" || value.description.trim() === "") {
    fail("description: required");
  } else if (value.description.length > 200) {
    fail("description: must be 200 characters or fewer");
  }

  const source = checkSource(value.source, fail);

  if (!isRecord(value.install)) {
    fail("install: expected an object");
  } else {
    if (value.install.command !== "pi") {
      fail("install.command: expected pi, got " + JSON.stringify(value.install.command));
    }
    if (source !== null && errors.length === 0 && typeof value.install.spec === "string") {
      const expected = sourceSpec(source);
      if (value.install.spec !== expected) {
        fail("install.spec: expected " + JSON.stringify(expected) + ", got " + JSON.stringify(value.install.spec));
      }
    } else if (typeof value.install.spec !== "string" || value.install.spec.trim() === "") {
      fail("install.spec: required");
    }
  }

  if (!Array.isArray(value.provides) || value.provides.length === 0) {
    fail("provides: expected at least one provided resource type");
  } else {
    const seen = new Set<string>();
    for (const item of value.provides) {
      if (typeof item !== "string" || !(PROVIDES as readonly string[]).includes(item)) {
        fail("provides: unknown resource type " + JSON.stringify(item));
        continue;
      }
      if (seen.has(item)) {
        fail("provides: duplicate resource type " + item);
      }
      seen.add(item);
    }
  }

  if (typeof value.category !== "string" || !(BUCKET_CATEGORIES as readonly string[]).includes(value.category)) {
    fail("category: expected one of " + BUCKET_CATEGORIES.join(", ") + ", got " + JSON.stringify(value.category));
  }
  if (typeof value.license !== "string" || !SPDX.test(value.license)) {
    fail("license: expected an SPDX identifier, got " + JSON.stringify(value.license));
  }
  if (typeof value.upstream !== "string" || !/^https:\/\/[^\s]+$/.test(value.upstream)) {
    fail("upstream: expected an https URL, got " + JSON.stringify(value.upstream));
  }
  if (typeof value.verifiedAt !== "string" || !ISO_DATE.test(value.verifiedAt)) {
    fail("verifiedAt: expected YYYY-MM-DD, got " + JSON.stringify(value.verifiedAt));
  } else if (Number.isNaN(Date.parse(value.verifiedAt + "T00:00:00Z"))) {
    fail("verifiedAt: not a real calendar date: " + value.verifiedAt);
  }
  if (typeof value.notes !== "string") {
    fail("notes: expected a string, possibly empty");
  }

  if (!ASCII_ONLY.test(JSON.stringify(value))) {
    fail("manifest: metadata must be ASCII");
  }
  return errors;
}

/** Parse-and-validate in one step; throws with the joined problem list. */
export function assertBucketManifest(value: unknown, label: string): BucketManifest {
  const errors = validateBucketManifest(value);
  if (errors.length > 0) {
    throw new Error(label + ": " + errors.join("; "));
  }
  return value as BucketManifest;
}
