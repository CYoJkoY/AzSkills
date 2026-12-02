/*
 * The bucket panel's state.
 *
 * `/azskills-bucket` is a terminal screen: a list of pinned third-party packages
 * with a search line, one tab per category, and a checkbox per row. None of that
 * interaction needs the model, so the state lives here as pure functions over an
 * explicit value. The component below `src/pi-extensions/` renders this state and
 * turns keys into transitions; a test drives both without a terminal.
 *
 * Two rules shape the model:
 *
 * - A package that is already installed is never selectable. Showing it keeps the
 *   list honest about what the bucket contains, and refusing the checkbox keeps
 *   the install set to what is actually missing.
 * - The install command is never composed here. Every row carries the `install.spec`
 *   its manifest pinned, so the panel cannot drift from the CLI.
 */

import { BUCKET_CATEGORIES, sourceIdentity } from "./bucket-manifest.ts";
import type { BucketCategory, BucketManifest } from "./bucket-manifest.ts";

/** The category tab that shows everything. */
export const ALL_CATEGORIES = "all";

export interface PanelState {
  /** Text typed into the search line. */
  readonly query: string;
  /** `all` or one of `BUCKET_CATEGORIES`. */
  readonly category: string;
  /** Index into the visible rows. */
  readonly cursor: number;
  /** Ids the user checked. Install order follows the manifest order, not this one. */
  readonly checked: readonly string[];
}

export interface PanelRow {
  readonly id: string;
  readonly displayName: string;
  readonly description: string;
  readonly category: BucketCategory;
  readonly source: "npm" | "git";
  /** The exact string `pi install` receives, copied from the manifest. */
  readonly spec: string;
  readonly installed: boolean;
  readonly checked: boolean;
}

export interface PanelTab {
  readonly id: string;
  readonly label: string;
  /** Packages the tab would show, so an empty tab is visible before it is opened. */
  readonly total: number;
  readonly missing: number;
}

const LABELS: Record<string, string> = {
  [ALL_CATEGORIES]: "All",
  code: "Code intelligence",
  context: "Context and cost",
  guard: "Guards",
  reference: "Reference",
  web: "Web",
  workflow: "Workflow",
};

export const createPanelState = (): PanelState => ({
  query: "",
  category: ALL_CATEGORIES,
  cursor: 0,
  checked: [],
});

export const categoryLabel = (id: string): string => LABELS[id] ?? id;

/**
 * What a row is called. The id always shows, because it is the name the manifest,
 * the settings file and `pi remove` all use; the display name follows in
 * parentheses only when it says something different.
 */
export const rowLabel = (row: PanelRow): string =>
  row.displayName === row.id ? row.id : row.id + " (" + row.displayName + ")";

/** The tabs to render: everything first, then the categories the bucket uses. */
export function panelTabs(manifests: readonly BucketManifest[], installed: ReadonlySet<string>): PanelTab[] {
  const present = new Set(manifests.map((manifest) => manifest.category));
  const ordered = BUCKET_CATEGORIES.filter((category) => present.has(category));
  return [ALL_CATEGORIES, ...ordered].map((id) => {
    const inTab = id === ALL_CATEGORIES ? manifests : manifests.filter((manifest) => manifest.category === id);
    return {
      id,
      label: categoryLabel(id),
      total: inTab.length,
      missing: inTab.filter((manifest) => !installed.has(sourceIdentity(manifest.source))).length,
    };
  });
}

const matchesQuery = (manifest: BucketManifest, query: string): boolean => {
  if (query === "") return true;
  const needle = query.toLowerCase();
  return (
    manifest.id.toLowerCase().includes(needle) ||
    manifest.displayName.toLowerCase().includes(needle) ||
    manifest.description.toLowerCase().includes(needle)
  );
};

/** The rows the current search and category select, in a stable order. */
export function panelRows(
  manifests: readonly BucketManifest[],
  installed: ReadonlySet<string>,
  state: PanelState,
): PanelRow[] {
  return manifests
    .filter((manifest) => state.category === ALL_CATEGORIES || manifest.category === state.category)
    .filter((manifest) => matchesQuery(manifest, state.query))
    .map((manifest) => {
      const isInstalled = installed.has(sourceIdentity(manifest.source));
      return {
        id: manifest.id,
        displayName: manifest.displayName,
        description: manifest.description,
        category: manifest.category,
        source: manifest.source.type,
        spec: manifest.install.spec,
        installed: isInstalled,
        // A checked id can outlive the filter that showed it. Rendering the flag
        // from the state keeps the count and the checkboxes agreeing.
        checked: !isInstalled && state.checked.includes(manifest.id),
      };
    });
}

/** Keep the cursor inside the visible rows after a filter change. */
export function clampCursor(state: PanelState, rowCount: number): PanelState {
  if (rowCount === 0) return state.cursor === 0 ? state : { ...state, cursor: 0 };
  const cursor = Math.min(Math.max(state.cursor, 0), rowCount - 1);
  return cursor === state.cursor ? state : { ...state, cursor };
}

export function setQuery(state: PanelState, query: string): PanelState {
  return { ...state, query, cursor: 0 };
}

export function setCategory(state: PanelState, category: string): PanelState {
  return { ...state, category, cursor: 0 };
}

/** Tab and Shift+Tab walk the tabs in the order they are rendered. */
export function cycleCategory(state: PanelState, tabs: readonly PanelTab[], delta: number): PanelState {
  if (tabs.length === 0) return state;
  const current = tabs.findIndex((tab) => tab.id === state.category);
  const from = current === -1 ? 0 : current;
  const next = (from + delta + tabs.length) % tabs.length;
  return setCategory(state, tabs[next]!.id);
}

export function moveCursor(state: PanelState, delta: number, rowCount: number): PanelState {
  if (rowCount === 0) return state;
  const next = (state.cursor + delta + rowCount) % rowCount;
  return { ...state, cursor: next };
}

/** Space on the highlighted row. An installed row refuses, and says so by not changing state. */
export function toggleCheck(state: PanelState, rows: readonly PanelRow[]): PanelState {
  const row = rows[state.cursor];
  if (row === undefined || row.installed) return state;
  const checked = state.checked.includes(row.id)
    ? state.checked.filter((id) => id !== row.id)
    : [...state.checked, row.id];
  return { ...state, checked };
}

/** `a` checks every row the filter currently shows that can still be installed. */
export function checkAllVisible(state: PanelState, rows: readonly PanelRow[]): PanelState {
  const selectable = rows.filter((row) => !row.installed).map((row) => row.id);
  const checked = [...new Set([...state.checked, ...selectable])];
  return checked.length === state.checked.length ? state : { ...state, checked };
}

export const clearChecks = (state: PanelState): PanelState => (state.checked.length === 0 ? state : { ...state, checked: [] });

/** The manifests the user asked to install, in bucket order, with their pinned specs. */
export function checkedManifests(
  manifests: readonly BucketManifest[],
  installed: ReadonlySet<string>,
  state: PanelState,
): BucketManifest[] {
  return manifests.filter(
    (manifest) => state.checked.includes(manifest.id) && !installed.has(sourceIdentity(manifest.source)),
  );
}

/** One message per ready pin: what it is and the command that installs it. */
export function panelSummary(rows: readonly PanelRow[], manifests: readonly BucketManifest[]): string {
  const installed = rows.filter((row) => row.installed).length;
  const parts = [rows.length + " pinned", installed + " installed", rows.length - installed + " available"];
  if (rows.length === 0) {
    const known = manifests.length;
    return "No pin matches. " + known + " pinned packages in this bucket, none of them matching the current search.";
  }
  return parts.join(" · ");
}
