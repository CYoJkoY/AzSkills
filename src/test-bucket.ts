/*
 * Bucket tests.
 *
 * The bucket decides which third-party Pi package version is trusted, so the
 * assertions here cover the parts a scheduler depends on: a manifest either
 * matches the schema or is rejected with a reason, a version comparison ignores
 * prereleases, a resolved release rewrites the pinned spec, and a dry run never
 * touches a file.
 */

import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  isDeclared,
  loadBucket,
  piManagedDir,
  piSettingsPath,
  readDeclarations,
  updateBucket,
} from "./bucket.ts";
import {
  BUCKET_DIR,
  assertBucketManifest,
  declaredIdentity,
  sourceIdentity,
  sourceSpec,
  validateBucketManifest,
} from "./bucket-manifest.ts";
import type { BucketManifest } from "./bucket-manifest.ts";
import { applyRelease, compareVersions, isNewer, parseReleaseTag, resolveGitRelease, resolveNpmRelease } from "./bucket-upstream.ts";
import type { UpstreamRelease } from "./bucket-upstream.ts";

const npmManifest: BucketManifest = {
  schemaVersion: 1,
  id: "context-mode",
  displayName: "context-mode",
  description: "Keeps large tool output out of the conversation.",
  source: {
    type: "npm",
    package: "context-mode",
    version: "2.2.4",
    tarball: "https://registry.npmjs.org/context-mode/-/context-mode-2.2.4.tgz",
    integrity: "sha512-/1qxpxGH412BjqXIQAFxq6tUs7d2r6l114t88ByezIlB6GhvCncnrdCrtpXO+WSz4ZNuoySUgzZV/genvAJS9g==",
  },
  install: { command: "pi", spec: "npm:context-mode@2.2.4" },
  provides: ["extensions", "skills"],
  category: "context",
  license: "Elastic-2.0",
  upstream: "https://github.com/mksglu/context-mode",
  verifiedAt: "2026-12-02",
  notes: "",
};

const gitManifest: BucketManifest = {
  schemaVersion: 1,
  id: "stop-that-shit",
  displayName: "Stop That Shit",
  description: "Blocks speculative hardening and scope creep in agent work through a guard and skills.",
  source: {
    type: "git",
    repository: "lennney/stop-that-shit",
    version: "0.2.6",
    ref: "0.2.6",
    commit: "8d50e944fde93b7f59e2620a36ccdcaaddb964cd",
  },
  install: {
    command: "pi",
    spec: "git:github.com/lennney/stop-that-shit@8d50e944fde93b7f59e2620a36ccdcaaddb964cd",
  },
  provides: ["extensions", "skills"],
  category: "guard",
  license: "MIT",
  upstream: "https://github.com/lennney/stop-that-shit",
  verifiedAt: "2026-12-02",
  notes: "",
};

// A valid manifest parses, and the spec it carries is derived from its source.
assert.deepEqual(validateBucketManifest(npmManifest), [], "A valid npm manifest passes the schema");
assert.deepEqual(validateBucketManifest(gitManifest), [], "A valid git manifest passes the schema");
assert.equal(sourceSpec(npmManifest.source), "npm:context-mode@2.2.4", "npm specs name the package and version");
assert.equal(
  sourceSpec(gitManifest.source),
  "git:github.com/lennney/stop-that-shit@8d50e944fde93b7f59e2620a36ccdcaaddb964cd",
  "git specs pin the commit, not the tag",
);

// Each way a manifest can drift from the contract reports its own message.
const broken = (patch: (manifest: Record<string, unknown>) => void): string[] => {
  const copy = JSON.parse(JSON.stringify(npmManifest)) as Record<string, unknown>;
  patch(copy);
  return validateBucketManifest(copy);
};
const floating = broken((manifest) => {
  (manifest.source as Record<string, unknown>).version = "latest";
});
assert.ok(
  floating.some((message) => message.startsWith("source.version:")),
  "A floating version is rejected: " + floating.join("; "),
);
const specDrift = broken((manifest) => {
  (manifest.install as Record<string, unknown>).spec = "npm:context-mode@2.0.0";
});
assert.ok(
  specDrift.some((message) => message.startsWith("install.spec:")),
  "A spec that disagrees with the source is rejected: " + specDrift.join("; "),
);
const noIntegrity = broken((manifest) => {
  (manifest.source as Record<string, unknown>).integrity = "";
});
assert.ok(
  noIntegrity.some((message) => message.startsWith("source.integrity:")),
  "A manifest without integrity data is rejected: " + noIntegrity.join("; "),
);
const badCommit = broken((manifest) => {
  manifest.source = { type: "git", repository: "a/b", version: "1.0.0", ref: "v1.0.0", commit: "abc123" };
  manifest.install = { command: "pi", spec: "git:github.com/a/b@abc123" };
});
assert.ok(
  badCommit.some((message) => message.startsWith("source.commit:")),
  "A short commit hash is rejected: " + badCommit.join("; "),
);
assert.throws(() => assertBucketManifest({ schemaVersion: 2 }, "sample"), /schemaVersion/, "schema 2 is rejected");
assert.deepEqual(validateBucketManifest([]), ["manifest: expected a JSON object"], "non-objects are rejected");

// Version comparison is numeric, not lexical, and prereleases are not releases.
assert.equal(compareVersions("2.10.0", "2.9.9"), 1, "2.10.0 is newer than 2.9.9");
assert.equal(compareVersions("0.2.6", "0.2.6"), 0, "equal versions compare as equal");
assert.equal(compareVersions("1.0.0", "1.0.1"), -1, "a patch bump is newer");
assert.equal(isNewer("0.2.6", "0.2.6"), false, "the same version is not newer");
assert.equal(parseReleaseTag("v0.1.0"), "0.1.0", "a v-prefixed tag parses");
assert.equal(parseReleaseTag("0.2.7-dsh.1"), null, "a prerelease tag is not a release");
assert.equal(parseReleaseTag("nightly"), null, "a non-version tag is not a release");

// Release resolution reads the registry and the tag list, and reports HTTP failures.
const fakeFetch = (payload: unknown, status = 200): typeof fetch =>
  (async () =>
    ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => payload,
    }) as unknown as Response) as typeof fetch;

assert.deepEqual(
  await resolveNpmRelease(
    "context-mode",
    fakeFetch({
      version: "2.3.0",
      dist: { tarball: "https://registry.npmjs.org/context-mode/-/context-mode-2.3.0.tgz", integrity: "sha512-abc==" },
    }),
  ),
  {
    version: "2.3.0",
    tarball: "https://registry.npmjs.org/context-mode/-/context-mode-2.3.0.tgz",
    integrity: "sha512-abc==",
  },
  "An npm release carries the tarball and integrity of the resolved version",
);
await assert.rejects(
  resolveNpmRelease("context-mode", fakeFetch({}, 404)),
  /npm context-mode: HTTP 404/,
  "A missing npm package reports the status",
);

const tags = [
  { name: "0.2.7-dsh.1", commit: { sha: "1".repeat(40) } },
  { name: "0.2.6", commit: { sha: "8d50e944fde93b7f59e2620a36ccdcaaddb964cd" } },
  { name: "0.2.10", commit: { sha: "2".repeat(40) } },
  { name: "not-a-release", commit: { sha: "3".repeat(40) } },
];
assert.deepEqual(
  await resolveGitRelease("lennney/stop-that-shit", fakeFetch(tags)),
  { version: "0.2.10", ref: "0.2.10", commit: "2".repeat(40) },
  "A git release takes the highest stable tag and ignores the prerelease",
);
await assert.rejects(
  resolveGitRelease("lennney/stop-that-shit", fakeFetch({ message: "rate limited" }, 403)),
  /HTTP 403 \(GitHub rate limit/, 
  "A rate-limited tag request explains the token",
);

// A resolved release rewrites the manifest; an older one leaves it untouched.
const npmRelease: UpstreamRelease = {
  version: "2.3.0",
  tarball: "https://registry.npmjs.org/context-mode/-/context-mode-2.3.0.tgz",
  integrity: "sha512-new==",
};
const movedNpm = applyRelease(npmManifest, npmRelease, "2026-12-03");
assert.equal(movedNpm.source.version, "2.3.0", "The new version is recorded");
assert.equal(movedNpm.install.spec, "npm:context-mode@2.3.0", "The install spec follows the version");
assert.equal(movedNpm.verifiedAt, "2026-12-03", "The verification date advances");
assert.deepEqual(validateBucketManifest(movedNpm), [], "An updated manifest still passes the schema");
assert.equal(
  applyRelease(npmManifest, { version: "2.2.4" }, "2026-12-03").verifiedAt,
  "2026-12-02",
  "A release that is not newer leaves the manifest alone",
);
const movedGit = applyRelease(
  gitManifest,
  { version: "0.2.10", ref: "0.2.10", commit: "2".repeat(40) },
  "2026-12-03",
);
assert.equal(
  movedGit.install.spec,
  "git:github.com/lennney/stop-that-shit@" + "2".repeat(40),
  "A git update repoints the commit pin",
);
assert.deepEqual(validateBucketManifest(movedGit), [], "An updated git manifest still passes the schema");

// Install targets are Pi's managed directories, not a directory of our own.
const home = path.join("C:", "Users", "sample");
assert.equal(piManagedDir(home), path.join(home, ".pi", "agent", "npm"), "npm packages land in Pi's npm directory");
assert.equal(piSettingsPath(home), path.join(home, ".pi", "agent", "settings.json"), "declarations live in Pi's settings");
assert.notEqual(piManagedDir(home), path.join(home, ".pi", "agent", "azskills"), "the bucket owns no package store");

// Declarations identify a package without its ref, in every form Pi accepts.
assert.equal(declaredIdentity("npm:context-mode"), "npm:context-mode", "an npm declaration keeps its name");
assert.equal(declaredIdentity("npm:context-mode@2.2.4"), "npm:context-mode", "an npm version is dropped");
assert.equal(declaredIdentity("npm:@tklu/pi-egm@0.6.2"), "npm:@tklu/pi-egm", "a scoped npm version is dropped");
assert.equal(
  declaredIdentity("https://github.com/lennney/stop-that-shit"),
  "github.com/lennney/stop-that-shit",
  "a repository URL identifies the package",
);
assert.equal(
  declaredIdentity("git:github.com/lennney/stop-that-shit@" + "8d50e944".padEnd(40, "0")),
  "github.com/lennney/stop-that-shit",
  "a git spec drops the pinned ref",
);
assert.equal(declaredIdentity("   "), null, "an empty declaration has no identity");
assert.equal(sourceIdentity(npmManifest.source), "npm:context-mode", "a manifest exposes the same identity");
assert.equal(
  isDeclared(gitManifest, ["https://github.com/Lennney/Stop-That-Shit"]),
  true,
  "a URL declaration matches its manifest regardless of case",
);
assert.equal(isDeclared(npmManifest, ["npm:context-mode@2.2.4"]), true, "an exact npm pin matches");
assert.equal(isDeclared(npmManifest, ["npm:pi-goal-x"]), false, "a different package does not match");

// loadBucket reads the real repository manifests, and readDeclarations tolerates
// a missing settings file instead of failing the command.
const repositoryEntries = await loadBucket();
assert.equal(repositoryEntries.length, 9, "The repository bucket holds nine manifests");
assert.deepEqual(
  [...repositoryEntries.map((entry) => entry.manifest.id)].sort(),
  [
    "context-mode",
    "context7-pi",
    "modern-web-guidance",
    "pi-egm",
    "pi-goal-x",
    "pi-serena",
    "rpiv-web-tools",
    "stop-that-shit",
    "token-economizer",
  ],
  "The bucket covers the nine packages that were requested",
);
for (const entry of repositoryEntries) {
  assert.deepEqual(validateBucketManifest(entry.manifest), [], "Packaged manifest passes the schema: " + entry.manifest.id);
  assert.equal(entry.file, path.join(BUCKET_DIR, entry.manifest.id + ".json"), "Manifest file matches its id: " + entry.manifest.id);
}
assert.deepEqual(await readDeclarations(path.join(tmpdir(), "definitely-missing-settings.json")), [], "A missing settings file yields no declarations");

// A dry run resolves and reports the move without writing; a real run writes once.
const scratch = mkdtempSync(path.join(tmpdir(), "bucket-"));
mkdirSync(path.join(scratch, BUCKET_DIR));
const scratchFile = path.join(BUCKET_DIR, npmManifest.id + ".json");
writeFileSync(path.join(scratch, scratchFile), JSON.stringify(npmManifest, null, 2) + "\n", "utf8");
const writes: Array<{ file: string; text: string }> = [];
const dry = await updateBucket([{ manifest: npmManifest, file: scratchFile }], {
  dryRun: true,
  bucketRoot: scratch,
  today: "2026-12-03",
  resolve: async () => npmRelease,
  write: async (file, text) => {
    writes.push({ file, text });
  },
});
assert.equal(dry.moved.length, 1, "A newer release is reported as a move");
assert.equal(dry.lines[0], "context-mode 2.2.4 -> 2.3.0", "The dry run names both versions");
assert.equal(writes.length, 0, "A dry run writes nothing");

const real = await updateBucket([{ manifest: npmManifest, file: scratchFile }], {
  dryRun: false,
  bucketRoot: scratch,
  today: "2026-12-03",
  resolve: async () => npmRelease,
  write: async (file, text) => {
    writes.push({ file, text });
  },
});
assert.equal(real.moved.length, 1, "The real run reports the same move");
assert.equal(writes.length, 1, "The real run writes exactly once");
const [firstWrite] = writes;
assert.ok(firstWrite !== undefined, "The real run produced one write");
assert.equal(firstWrite.file, scratchFile, "The real run writes the manifest file");
const written = JSON.parse(firstWrite.text) as BucketManifest;
assert.equal(written.source.version, "2.3.0", "The written manifest carries the new version");
assert.deepEqual(validateBucketManifest(written), [], "The written manifest still passes the schema");

// One failing upstream does not stop the others, and the failure is reported.
const failing = await updateBucket(
  [
    { manifest: npmManifest, file: scratchFile },
    { manifest: gitManifest, file: path.join(BUCKET_DIR, gitManifest.id + ".json") },
  ],
  {
    dryRun: true,
    bucketRoot: scratch,
    today: "2026-12-03",
    resolve: async (source) => {
      if (source.type === "npm") {
        throw new Error("registry unreachable");
      }
      return { version: "0.2.6", ref: "0.2.6", commit: gitManifest.source.type === "git" ? gitManifest.source.commit : "" };
    },
    write: async () => {
      throw new Error("must not write during a dry run");
    },
  },
);
assert.equal(failing.failures.length, 1, "The unreachable upstream is reported once");
const [firstFailure] = failing.failures;
assert.ok(firstFailure !== undefined, "The failure was reported");
assert.match(firstFailure, /context-mode: registry unreachable/, "The failure names the package and the cause");
assert.equal(failing.moved.length, 0, "Nothing moved when the only candidate failed");

console.log("Bucket tests passed: schema, resolution, identity, install paths, and dry-run updates.");