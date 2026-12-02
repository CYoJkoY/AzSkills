/*
 * The bucket panel state, without a terminal.
 *
 * `/azskills-bucket` is a screen, but nothing about its list is visual: the search,
 * the category tabs, the way an installed package refuses the checkbox and the set
 * that Enter installs are all decisions over plain data. Those decisions are what a
 * user feels when a filter keeps a stale check or a cursor escapes an empty list, so
 * they are tested here directly, and the component test only proves the keys reach
 * them.
 */

import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readManifests } from './bucket-audit.ts';
import { BUCKET_CATEGORIES, sourceIdentity } from './bucket-manifest.ts';
import type { BucketCategory, BucketManifest } from './bucket-manifest.ts';
import {
  ALL_CATEGORIES,
  checkAllVisible,
  checkedManifests,
  clampCursor,
  clearChecks,
  createPanelState,
  cycleCategory,
  moveCursor,
  panelRows,
  panelSummary,
  panelTabs,
  rowLabel,
  setCategory,
  setQuery,
  toggleCheck,
} from './bucket-panel.ts';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const none = new Set<string>();

const fixture = (
  id: string,
  category: BucketCategory,
  description: string,
  displayName = id,
): BucketManifest => ({
  schemaVersion: 1,
  id,
  displayName,
  description,
  source: { type: 'npm', package: id, version: '1.0.0', tarball: 'https://example.com/' + id + '.tgz', integrity: 'sha512-' },
  install: { command: 'pi', spec: 'npm:' + id + '@1.0.0' },
  provides: ['extensions'],
  category,
  license: 'MIT',
  upstream: 'https://example.com/' + id,
  verifiedAt: '2026-12-02',
  notes: '',
});

const manifests: BucketManifest[] = [
  fixture('alpha-context', 'context', 'Keeps large tool output out of the conversation.'),
  fixture('beta-web', 'web', 'Fetches pages from the network.'),
  fixture('gamma-guard', 'guard', 'Blocks speculative hardening.'),
  fixture('delta-context', 'context', 'Counts tokens before the turn.'),
];

// 1. A fresh panel shows the whole bucket and starts on the first row.
const fresh = createPanelState();
assert.equal(fresh.query, '');
assert.equal(fresh.category, ALL_CATEGORIES);
assert.deepEqual(
  panelRows(manifests, none, fresh).map((row) => row.id),
  ['alpha-context', 'beta-web', 'gamma-guard', 'delta-context'],
  'The unfiltered panel lists every pin in bucket order',
);

// A row carries what the screen prints: what it is, where it comes from, and the
// exact command Enter would run.
const firstRow = panelRows(manifests, none, fresh)[0]!;
assert.equal(firstRow.displayName, 'alpha-context');
assert.equal(firstRow.category, 'context');
assert.equal(firstRow.source, 'npm');
assert.equal(firstRow.spec, 'npm:alpha-context@1.0.0');
assert.equal(firstRow.installed, false);
assert.equal(firstRow.checked, false);

// The row label always leads with the id, because that is the name the manifest, the
// settings file and `pi remove` use. The display name follows only when it adds
// something: five of the nine real pins would otherwise never show their id.
assert.equal(rowLabel(firstRow), 'alpha-context', 'A pin whose display name is its id is named once');
assert.equal(
  rowLabel({ ...firstRow, displayName: 'Alpha Context' }),
  'alpha-context (Alpha Context)',
  'A pin whose display name differs keeps both',
);

// 2. Search filters on id, display name and description, and empty stays everything.
assert.deepEqual(
  panelRows(manifests, none, setQuery(fresh, 'context')).map((row) => row.id),
  ['alpha-context', 'delta-context'],
  'The search matches an id',
);
assert.deepEqual(
  panelRows(manifests, none, setQuery(fresh, 'zzz')).map((row) => row.id),
  [],
  'A query that matches nothing empties the list instead of falling back to everything',
);
assert.deepEqual(
  panelRows(manifests, none, setQuery(fresh, 'speculative')).map((row) => row.id),
  ['gamma-guard'],
  'The search matches a description',
);
assert.deepEqual(
  panelRows(manifests, none, setQuery(fresh, 'GAMMA')).map((row) => row.id),
  ['gamma-guard'],
  'The search ignores case',
);
assert.equal(
  panelRows(manifests, none, setQuery(fresh, '')).length,
  manifests.length,
  'Clearing the query brings the whole bucket back',
);
assert.equal(setQuery(fresh, 'web').cursor, 0, 'A new query puts the cursor back on the first row');

// 3. Categories narrow the list, and the tabs are ordered by the schema, not by
// whatever order the manifests happen to sit in.
const tabs = panelTabs(manifests, none);
assert.deepEqual(
  tabs.map((tab) => tab.id),
  [ALL_CATEGORIES, ...BUCKET_CATEGORIES.filter((category) => manifests.some((m) => m.category === category))],
  'The first tab is everything, then the schema order of the categories in use',
);
assert.equal(tabs[0]!.total, 4);
assert.equal(tabs.find((tab) => tab.id === 'context')!.total, 2);
assert.equal(
  tabs.find((tab) => tab.id === 'context')!.missing,
  2,
  'A tab counts what is still installable, so an empty tab is visible before it is opened',
);
assert.deepEqual(
  panelRows(manifests, none, setCategory(fresh, 'context')).map((row) => row.id),
  ['alpha-context', 'delta-context'],
  'A category tab shows only its own rows',
);
assert.equal(setCategory(fresh, 'context').cursor, 0, 'Switching tabs puts the cursor back on the first row');
assert.deepEqual(
  panelRows(manifests, none, setCategory(setQuery(fresh, 'guard'), 'context')).length,
  0,
  'Search and category compose',
);

const contextTab = setCategory(fresh, 'context');
assert.equal(cycleCategory(contextTab, tabs, 1).category, 'guard', 'Tab advances to the next tab');
assert.equal(cycleCategory(cycleCategory(contextTab, tabs, 1), tabs, 1).category, 'web', 'Tab keeps advancing');
assert.equal(cycleCategory(contextTab, tabs, -1).category, ALL_CATEGORIES, 'Shift+Tab goes back');
assert.equal(
  cycleCategory(setCategory(fresh, 'web'), tabs, 1).category,
  ALL_CATEGORIES,
  'Tab on the last tab wraps to the first',
);
assert.equal(
  cycleCategory(setCategory(fresh, 'web'), tabs, -1).category,
  'guard',
  'Shift+Tab walks back through the categories',
);

// 4. Space toggles the row under the cursor, and only that row.
const toggled = toggleCheck(fresh, panelRows(manifests, none, fresh));
assert.deepEqual(toggled.checked, ['alpha-context']);
assert.equal(
  panelRows(manifests, none, toggled)[0]!.checked,
  true,
  'The row renders as checked',
);
assert.deepEqual(toggleCheck(toggled, panelRows(manifests, none, toggled)).checked, [], 'Space again clears the check');

const moved = moveCursor(fresh, 1, manifests.length);
assert.equal(moved.cursor, 1);
assert.deepEqual(
  toggleCheck(moved, panelRows(manifests, none, moved)).checked,
  ['beta-web'],
  'Space checks the row the cursor is on',
);
assert.equal(moveCursor(fresh, -1, manifests.length).cursor, manifests.length - 1, 'Up from the first row wraps');
assert.equal(moveCursor(moved, 1, manifests.length).cursor, 2, 'Down advances');
assert.equal(moveCursor(fresh, 1, 0).cursor, 0, 'Moving in an empty list stays put');

// 5. An installed package is listed and greyed, and refuses the checkbox.
const installedOne = new Set([sourceIdentity(manifests[0]!.source)]);
const withInstalled = panelRows(manifests, installedOne, fresh);
assert.equal(withInstalled[0]!.installed, true, 'An installed pin still appears in the list');
assert.equal(
  toggleCheck(fresh, withInstalled),
  fresh,
  'Space on an installed row changes nothing, so it can never be installed twice',
);
assert.equal(
  panelTabs(manifests, installedOne).find((tab) => tab.id === 'context')!.missing,
  1,
  'An installed pin leaves the missing count',
);

// The check state and the installed set cannot disagree: a package that appeared
// since the box was ticked renders as installed and unchecked.
const staleChecked = { ...fresh, checked: ['alpha-context'] };
const afterInstall = panelRows(manifests, installedOne, staleChecked);
assert.equal(afterInstall[0]!.checked, false, 'A checked pin that is now installed renders as installed');
assert.deepEqual(
  checkedManifests(manifests, installedOne, staleChecked).map((manifest) => manifest.id),
  [],
  'A now-installed pin is dropped from the install set',
);

// 6. `a` checks everything the filter shows and skips what is installed.
// `a` is "everything I could install", so an installed row is listed but never
// selected: the checkbox on it does nothing, and select-all agrees with the checkbox.
const allChecked = checkAllVisible(fresh, withInstalled);
assert.deepEqual(
  allChecked.checked,
  ['beta-web', 'gamma-guard', 'delta-context'],
  'Select-all skips the installed pin',
);
assert.equal(
  checkAllVisible(fresh, panelRows(manifests, none, setCategory(fresh, 'context'))).checked.join(','),
  'alpha-context,delta-context',
  'All selects the filtered rows, not the whole bucket',
);
assert.deepEqual(checkAllVisible(toggled, panelRows(manifests, none, toggled)).checked.length, manifests.length);
assert.equal(
  checkAllVisible(toggled, withInstalled).checked.includes('alpha-context'),
  true,
  'A check made before the package appeared as installed is kept, not silently dropped',
);
assert.deepEqual(clearChecks(allChecked).checked, []);
assert.equal(clearChecks(fresh), fresh, 'Clearing an empty selection changes nothing');

// Enter installs the checked set in bucket order, whatever order it was checked in.
const outOfOrder = { ...fresh, checked: ['gamma-guard', 'alpha-context'] };
assert.deepEqual(
  checkedManifests(manifests, none, outOfOrder).map((manifest) => manifest.id),
  ['alpha-context', 'gamma-guard'],
  'The install order follows the bucket, so two runs install in the same order',
);
assert.deepEqual(checkedManifests(manifests, none, fresh), [], 'Nothing checked installs nothing');

// 7. The cursor cannot escape a shrinking list.
assert.equal(clampCursor({ ...fresh, cursor: 3 }, 1).cursor, 0, 'A filter that shrinks the list pulls the cursor in');
assert.equal(clampCursor({ ...fresh, cursor: 2 }, 3).cursor, 2, 'A cursor inside the list is left alone');
assert.equal(clampCursor({ ...fresh, cursor: 0 }, 0).cursor, 0, 'An empty list sits on row zero');

// 8. The summary line counts what the screen shows, and says so when nothing matches.
assert.equal(panelSummary(withInstalled, manifests), '4 pinned · 1 installed · 3 available');
assert.ok(
  panelSummary([], manifests).includes('No pin matches'),
  'An empty search result says so instead of showing a zero',
);
assert.ok(panelSummary([], manifests).includes('4 pinned'), 'The empty result still says how large the bucket is');

// 9. The real bucket carries a category the panel can tab to.
const real = readManifests(path.join(repository, 'bucket'));
assert.equal(real.unreadable.length, 0, 'Every packaged manifest is readable');
assert.equal(real.manifests.length, 9, 'The shipped bucket still pins nine packages');
for (const manifest of real.manifests) {
  assert.ok(
    BUCKET_CATEGORIES.includes(manifest.category),
    manifest.id + ' carries a category from the closed vocabulary',
  );
}
const realTabs = panelTabs(real.manifests, none);
assert.equal(realTabs[0]!.total, real.manifests.length, 'The All tab counts every real pin');
assert.ok(
  realTabs.length > 1,
  'The real bucket fills more than one tab, so the category filter has something to do',
);
assert.equal(
  realTabs.slice(1).reduce((sum, tab) => sum + tab.total, 0),
  real.manifests.length,
  'Every real pin lands in exactly one category tab',
);

console.log(
  'Bucket panel tests passed: ' +
    real.manifests.length +
    ' pins across ' +
    (realTabs.length - 1) +
    ' categories; search, tabs, checkbox, installed rows and the install set behave.',
);
