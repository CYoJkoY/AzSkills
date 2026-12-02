/*
 * Upstream release resolution for bucket manifests.
 *
 * Everything here is pure or injectable so the tests can run without a network:
 * `resolveNpmRelease` and `resolveGitRelease` accept a fetch implementation, and
 * `applyRelease` takes the manifest plus the release it resolved.
 */

import type { BucketManifest, BucketSource } from "./bucket-manifest.ts";
import { sourceSpec } from "./bucket-manifest.ts";

export interface UpstreamRelease {
  version: string;
  /** npm only */
  tarball?: string;
  integrity?: string;
  /** git only */
  ref?: string;
  commit?: string;
}

type FetchLike = typeof fetch;

const RELEASE_VERSION = /^(?:v)?(\d+\.\d+\.\d+)$/;

export function parseReleaseTag(tag: string): string | null {
  const match = RELEASE_VERSION.exec(tag.trim());
  return match === null ? null : (match[1] ?? null);
}

/** Numeric x.y.z comparison. Prereleases never reach this function. */
export function compareVersions(left: string, right: string): number {
  const a = left.split(".").map((part) => Number(part));
  const b = right.split(".").map((part) => Number(part));
  for (let index = 0; index < 3; index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) {
      return difference > 0 ? 1 : -1;
    }
  }
  return 0;
}

export function isNewer(candidate: string, current: string): boolean {
  return compareVersions(candidate, current) > 0;
}

async function readJson(response: Response, label: string): Promise<unknown> {
  if (!response.ok) {
    const hint =
      response.status === 403 || response.status === 429
        ? " (GitHub rate limit: set GITHUB_TOKEN to raise it)"
        : "";
    throw new Error(label + ": HTTP " + response.status + hint);
  }
  return (await response.json()) as unknown;
}

export async function resolveNpmRelease(pkg: string, request: FetchLike = fetch): Promise<UpstreamRelease> {
  const label = "npm " + pkg;
  const encoded = pkg.replace("/", "%2f");
  const document = await readJson(await request("https://registry.npmjs.org/" + encoded + "/latest"), label);
  if (typeof document !== "object" || document === null) {
    throw new Error(label + ": unexpected registry response");
  }
  const record = document as Record<string, unknown>;
  const version = record.version;
  const dist = record.dist;
  if (typeof version !== "string" || parseReleaseTag(version) === null) {
    throw new Error(label + ": registry returned no stable x.y.z version");
  }
  if (typeof dist !== "object" || dist === null) {
    throw new Error(label + ": registry returned no dist metadata");
  }
  const tarball = (dist as Record<string, unknown>).tarball;
  const integrity = (dist as Record<string, unknown>).integrity;
  if (typeof tarball !== "string" || typeof integrity !== "string" || integrity === "") {
    throw new Error(label + ": registry returned no tarball or integrity for " + version);
  }
  return { version, tarball, integrity };
}

interface GithubTag {
  name: string;
  commit: { sha: string };
}

export async function resolveGitRelease(repo: string, request: FetchLike = fetch): Promise<UpstreamRelease> {
  const label = "git " + repo;
  const token = process.env.GITHUB_TOKEN;
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "azskills-bucket",
  };
  if (token !== undefined && token !== "") {
    headers.Authorization = "Bearer " + token;
  }
  const document = await readJson(
    await request("https://api.github.com/repos/" + repo + "/tags?per_page=100", { headers }),
    label,
  );
  if (!Array.isArray(document)) {
    throw new Error(label + ": unexpected tag response");
  }
  const candidate = (document as GithubTag[])
    .map((tag) => ({ tag, version: parseReleaseTag(String(tag?.name ?? "")) }))
    .filter((entry): entry is { tag: GithubTag; version: string } => entry.version !== null)
    .filter((entry) => typeof entry.tag.commit?.sha === "string")
    .sort((left, right) => compareVersions(right.version, left.version))[0];
  if (candidate === undefined) {
    throw new Error(label + ": no stable x.y.z tag found");
  }
  return {
    version: candidate.version,
    ref: candidate.tag.name,
    commit: candidate.tag.commit.sha,
  };
}

export async function resolveRelease(source: BucketSource, request: FetchLike = fetch): Promise<UpstreamRelease> {
  return source.type === "npm"
    ? resolveNpmRelease(source.package, request)
    : resolveGitRelease(source.repository, request);
}

/**
 * Fold a resolved release into a manifest. Pure: the caller decides whether to
 * write the result. A release that is not newer returns the manifest unchanged.
 */
export function applyRelease(manifest: BucketManifest, release: UpstreamRelease, today: string): BucketManifest {
  if (!isNewer(release.version, manifest.source.version)) {
    return manifest;
  }
  const source: BucketSource =
    manifest.source.type === "npm"
      ? {
          type: "npm",
          package: manifest.source.package,
          version: release.version,
          tarball: release.tarball ?? manifest.source.tarball,
          integrity: release.integrity ?? manifest.source.integrity,
        }
      : {
          type: "git",
          repository: manifest.source.repository,
          version: release.version,
          ref: release.ref ?? release.version,
          commit: release.commit ?? manifest.source.commit,
        };
  return {
    ...manifest,
    source,
    install: { command: "pi", spec: sourceSpec(source) },
    verifiedAt: today,
  };
}

/** Today as YYYY-MM-DD in UTC, so a scheduled run is reproducible. */
export function today(): string {
  return new Date().toISOString().slice(0, 10);
}