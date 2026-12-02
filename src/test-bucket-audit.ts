/*
 * Bucket audit tests.
 *
 * The audit decides what a Pi session is told at startup, so the four outcomes
 * that matter each get an assertion: everything pinned is present, a declaration
 * that did not install, a package nobody declared, and a packaged bucket that is
 * partly unreadable. The tests read the repository's real manifests, so a manifest
 * that stops parsing fails here rather than in a user's session.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { copyFileSync, readdirSync } from 'node:fs';
import {
  auditBucket,
  auditNotice,
  bucketAuditNotice,
  installedIdentities,
  personalSettings,
  projectSettings,
  readDeclarationsFrom,
  readManifests,
} from './bucket-audit.ts';
import { sourceIdentity } from './bucket-manifest.ts';
import type { BucketManifest } from './bucket-manifest.ts';

const root = path.resolve(import.meta.dirname, '..');
const repositoryBucket = path.join(root, 'bucket');

const temp = mkdtempSync(path.join(tmpdir(), 'azskills-bucket-audit-'));

/** A copy of the shipped bucket, so a test can add or break one manifest. */
function bucketCopy(label: string): string {
  const directory = path.join(temp, label, 'bucket');
  mkdirSync(directory, { recursive: true });
  for (const name of readdirSync(repositoryBucket)) {
    copyFileSync(path.join(repositoryBucket, name), path.join(directory, name));
  }
  return directory;
}

const manifests = readManifests(repositoryBucket).manifests;
assert.ok(manifests.length > 0, 'The repository bucket holds the manifests the audit reads');
const everySpec = manifests.map((manifest) => manifest.install.spec);
const everyDeclaration = manifests.map((manifest) => manifest.install.spec);
const everyIdentity = manifests.map((manifest) => sourceIdentity(manifest.source));

// The identity a settings file records and the identity the installed tree records
// have to agree, or a present package reads as missing.
assert.equal(sourceIdentity({ type: 'npm', package: '@bacnh85/pi-serena' } as BucketManifest['source']), 'npm:@bacnh85/pi-serena');
assert.equal(
  sourceIdentity({ type: 'git', repository: 'microsoft/TokenEconomizer' } as BucketManifest['source']),
  'github.com/microsoft/tokeneconomizer',
  'A git identity is the lowercased repository, because directory case does not survive every filesystem',
);

// 1. Everything declared and installed: the audit says nothing at all.
const complete = auditBucket(manifests, everyDeclaration, new Set(everyIdentity));
assert.deepEqual(
  complete.map((row) => row.state),
  everyIdentity.map(() => 'installed'),
  'Every pin reads as installed when both halves are present',
);
assert.equal(auditNotice(complete), null, 'A complete set produces no notice, so a quiet session stays quiet');

// 2. Declared but not installed: Pi has the entry and not the package.
const declaredMissing = auditBucket(manifests, everyDeclaration, new Set());
assert.deepEqual(
  declaredMissing.map((row) => row.state),
  everyIdentity.map(() => 'declared-missing'),
  'A declaration without an installed package is its own state',
);
const missingNotice = auditNotice(declaredMissing);
assert.ok(missingNotice !== null, 'A missing package produces a notice');
assert.equal(
  missingNotice.includes('\n'),
  false,
  'The notice is one line: the panel carries the per-package detail now',
);
assert.ok(
  missingNotice.includes('9 of 9') || missingNotice.includes('of 9 pinned'),
  'The notice counts the gap against the bucket',
);
assert.ok(
  missingNotice.includes('/azskills-bucket'),
  'The notice names the command that resolves it instead of pasting nine commands',
);
for (const spec of everySpec) {
  assert.equal(missingNotice.includes(spec), false, 'The startup notice no longer pastes the command for ' + spec);
}

// 3. Neither declared nor installed: the package was never asked for.
const undeclared = auditBucket(manifests, [], new Set());
assert.deepEqual(
  undeclared.map((row) => row.state),
  everyIdentity.map(() => 'undeclared'),
  'A pin with no declaration and no package is undeclared',
);
assert.ok(
  (auditNotice(undeclared) ?? '').includes('/azskills-bucket'),
  'An undeclared pin points at the same command',
);

// A single pin in a healthy set is the ordinary case: one gap, not nine.
const one = manifests[0]!;
const oneMissing = auditBucket(
  manifests,
  everyDeclaration,
  new Set(everyIdentity.filter((identity) => identity !== sourceIdentity(one.source))),
);
assert.equal(oneMissing.filter((row) => row.state !== 'installed').length, 1, 'Only the absent pin is reported');
assert.equal(
  auditNotice(oneMissing),
  'AzSkills bucket: 1 of ' +
    manifests.length +
    ' pinned third-party Pi package is not installed. Run /azskills-bucket.',
);

// 4. A packaged bucket that is partly unreadable degrades to a line, never a throw.
const brokenBucket = bucketCopy('broken');
writeFileSync(path.join(brokenBucket, 'zz-broken.json'), '{"schemaVersion": 1, "id": "not kebab"}\n', 'utf8');
const broken = readManifests(brokenBucket);
assert.equal(broken.manifests.length, manifests.length, 'One unreadable manifest does not hide the readable ones');
assert.equal(broken.unreadable.length, 1, 'The unreadable manifest is reported by name');
assert.ok(broken.unreadable[0]!.startsWith('zz-broken.json: '), 'The report names the file and the reason');
const brokenNotice = bucketAuditNotice({
  bucketDir: brokenBucket,
  settingsFiles: [],
  piHome: path.join(temp, 'empty-home'),
});
assert.ok(brokenNotice !== null, 'A partly unreadable bucket still reports');
assert.ok(
  brokenNotice.includes('could not be read'),
  'The notice explains the unreadable manifest instead of failing the session',
);
assert.equal(brokenNotice.includes('\n'), false, 'A broken manifest also stays on one line');

// An unreadable bucket with no readable manifest still answers with one sentence.
const unreadableNotice = auditNotice([], ['bucket: not readable']);
assert.ok(
  unreadableNotice !== null && unreadableNotice.includes('1 packaged pin manifest could not be read'),
  'A missing bucket directory is reported once, with the command that shows the detail',
);
assert.ok((unreadableNotice ?? '').includes('/azskills-bucket'), 'The degraded notice still names the panel');

// The installed tree is read from Pi's own layout: npm packages by name, git
// packages by host, owner and repository.
const piHome = path.join(temp, 'pi-home');
mkdirSync(path.join(piHome, 'npm', 'node_modules', 'context-mode'), { recursive: true });
mkdirSync(path.join(piHome, 'npm', 'node_modules', '@bacnh85', 'pi-serena'), { recursive: true });
mkdirSync(path.join(piHome, 'git', 'github.com', 'microsoft', 'TokenEconomizer'), { recursive: true });
const installed = installedIdentities(piHome);
assert.ok(installed.has('npm:context-mode'), 'An npm package is identified by its name');
assert.ok(installed.has('npm:@bacnh85/pi-serena'), 'A scoped npm package keeps its scope');
assert.ok(!installed.has('npm:@bacnh85'), 'A scope directory alone is not an installed package');
assert.ok(installed.has('github.com/microsoft/tokeneconomizer'), 'A git package is identified by repository, lowercased');

// Declarations are read from every settings file, in both accepted shapes.
const settingsFile = path.join(temp, 'settings.json');
writeFileSync(
  settingsFile,
  JSON.stringify({
    packages: [
      'npm:context-mode@2.2.4',
      { source: 'https://github.com/microsoft/TokenEconomizer' },
      { source: 'npm:@tklu/pi-egm@0.6.2', skills: [] },
    ],
  }),
  'utf8',
);
assert.deepEqual(
  readDeclarationsFrom([settingsFile, path.join(temp, 'absent.json')]),
  ['npm:context-mode@2.2.4', 'https://github.com/microsoft/TokenEconomizer', 'npm:@tklu/pi-egm@0.6.2'],
  'Both declaration shapes are read, and a missing settings file declares nothing',
);

// A declared URL, a declared exact version and an installed directory all land on
// the same three states.
const mixed = auditBucket(
  manifests,
  ['npm:context-mode@2.2.4', 'https://github.com/microsoft/TokenEconomizer'],
  new Set(['npm:context-mode']),
);
const state = (id: string): string => mixed.find((row) => row.id === id)?.state ?? 'absent';
assert.equal(state('context-mode'), 'installed', 'A declared and installed pin is installed');
assert.equal(state('token-economizer'), 'declared-missing', 'A declared URL with no package is declared-missing');
assert.equal(state('pi-serena'), 'undeclared', 'An untouched pin is undeclared');

// The default settings paths are the ones Pi writes to.
assert.equal(personalSettings(path.join(temp, 'home')), path.join(temp, 'home', '.pi', 'agent', 'settings.json'));
assert.equal(projectSettings(path.join(temp, 'project')), path.join(temp, 'project', '.pi', 'settings.json'));

// 5. The end-to-end entry point reads the real manifests from a directory and
// returns nothing when the pins are present.
const completePiHome = path.join(temp, 'complete-home');
for (const manifest of manifests) {
  if (manifest.source.type === 'npm') {
    const directory = path.join(completePiHome, 'npm', 'node_modules', ...manifest.source.package.split('/'));
    mkdirSync(directory, { recursive: true });
  } else {
    const directory = path.join(completePiHome, 'git', 'github.com', ...manifest.source.repository.split('/'));
    mkdirSync(directory, { recursive: true });
  }
}
const completeSettings = path.join(temp, 'complete-settings.json');
writeFileSync(completeSettings, JSON.stringify({ packages: everyDeclaration }), 'utf8');
assert.equal(
  bucketAuditNotice({ bucketDir: repositoryBucket, settingsFiles: [completeSettings], piHome: completePiHome }),
  null,
  'A session with every pin installed is told nothing',
);
assert.ok(
  bucketAuditNotice({ bucketDir: repositoryBucket, settingsFiles: [], piHome: path.join(temp, 'bare-home') }) !== null,
  'A session with no Pi home reports every pin',
);

console.log(
  'Bucket audit tests passed: ' +
    manifests.length +
    ' manifests read, installed / declared-missing / undeclared states separated, a partly unreadable bucket degraded to one line, and a complete set silent.',
);
