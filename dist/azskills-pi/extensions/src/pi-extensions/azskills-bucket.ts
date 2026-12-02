/*
 * `/azskills-bucket`: install the pinned third-party Pi packages from a terminal
 * panel.
 *
 * The bucket pins nine packages, and a package cannot install another one while it
 * loads. Reporting the gap at session start told the user what was missing but left
 * them to copy commands by hand. This extension closes that loop without asking the
 * model anything: the panel is a TUI component, the keys move a cursor, and the
 * install is `pi install` for the spec each manifest already pins.
 *
 * Two things stay outside this file. The list, the filters and the checkbox rules
 * are pure functions in `src/bucket-panel.ts`. The pinned specs and the installed
 * set come from the manifests and from `src/bucket-audit.ts`, so the panel cannot
 * drift from the CLI or from the session-start check.
 *
 * This is the one extension module allowed to start a process: installing a package
 * means running `pi install`, and there is no host API for it. Every other module
 * stays process-free, and the test asserts that boundary explicitly.
 */

import { spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { installedIdentities } from "../bucket-audit.ts";
import type { BucketManifest } from "../bucket-manifest.ts";
import {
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
} from "../bucket-panel.ts";
import type { PanelRow, PanelState } from "../bucket-panel.ts";
import { extensionRoots, mirrorPath } from "./hook-runner.ts";

/** The result of one `pi install`. A failure keeps its reason for the panel. */
export interface InstallOutcome {
  readonly ok: boolean;
  readonly detail: string;
}

/** Runs one install and reports its output lines as they arrive. */
export type Installer = (spec: string, onLine: (line: string) => void) => Promise<InstallOutcome>;

/** Only the members this extension uses, so no host package is imported. */
interface PiTheme {
  fg(color: string, text: string): string;
}

interface PiKeybindings {
  matches(data: string, action: string): boolean;
}

interface PiTui {
  requestRender(): void;
}

interface PiComponent {
  render(width: number): string[];
  handleInput(data: string): void;
  invalidate(): void;
}

interface PiUi {
  notify(message: string, level?: "info" | "warning" | "error"): void;
  custom<T>(
    factory: (tui: PiTui, theme: PiTheme, keybindings: PiKeybindings, done: (value: T) => void) => PiComponent,
    options?: Record<string, unknown>,
  ): Promise<T>;
}

interface PiCommandContext {
  readonly cwd?: string;
  readonly mode?: string;
  readonly ui?: PiUi;
}

interface PiBucketApi {
  registerCommand?(name: string, definition: { description: string; handler: (args: string, context: PiCommandContext) => Promise<void> | void }): void;
}

/**
 * Where the panel reads from. Pi calls the factory with the API alone, so every
 * field defaults from the package's own location; a test supplies its own home,
 * bucket directory and installer.
 */
export interface BucketPanelOverrides {
  /** Directory holding the packaged `<id>.json` manifests. */
  bucketDir?: string;
  /** Pi home, defaulting to `~/.pi/agent`. */
  piHome?: string;
  /** The user's home directory. */
  home?: string;
  /** Test seam: replace the real `pi install` runner. */
  install?: Installer;
}

/** How many rows the panel shows before it scrolls. */
const WINDOW = 10;
/** How many finished installs stay on screen, and how much live output one shows. */
const RESULTS = 12;
const LIVE = 3;

/**
 * The width helpers the panel measures and truncates with. Pi ships
 * `@earendil-works/pi-tui` to extensions and its truncation counts terminal
 * columns, so a wide or combining character does not leave a ragged edge.
 */
interface TuiMeasure {
  visibleWidth(text: string): number;
  truncateToWidth(text: string, width: number, ellipsis?: string): string;
}

/**
 * Counting code points is the fallback for a host that cannot provide the
 * package: a plain Node run, or a test that loads the packaged file from a
 * temporary directory. It is right for the ASCII metadata the schema enforces,
 * and it never stops the panel from opening.
 */
const localMeasure: TuiMeasure = {
  visibleWidth: (text) => [...text].length,
  truncateToWidth: (text, width, ellipsis = "...") => {
    if (width <= 0) return "";
    const characters = [...text];
    if (characters.length <= width) return text;
    if (width <= [...ellipsis].length) return characters.slice(0, width).join("");
    return characters.slice(0, width - [...ellipsis].length).join("") + ellipsis;
  },
};

let measure: TuiMeasure = localMeasure;

/**
 * The host package is adopted as soon as the import lands, without making the panel
 * wait for it: loading happens when this module loads, long before anyone opens the
 * panel, and a host that cannot provide the package keeps the fallback above.
 */
const adoptHostMeasure = async (): Promise<void> => {
  // A variable specifier keeps the compiler from resolving a package this module
  // deliberately does not depend on: the host provides it, and only at runtime.
  const specifier: string = "@earendil-works/pi-tui";
  try {
    const host = (await import(specifier)) as Partial<TuiMeasure>;
    if (typeof host.visibleWidth === "function" && typeof host.truncateToWidth === "function") {
      measure = { visibleWidth: host.visibleWidth, truncateToWidth: host.truncateToWidth };
    }
  } catch {
    // Keep the local fallback.
  }
};

void adoptHostMeasure();

const readManifestFiles = (directory: string): { manifests: BucketManifest[]; unreadable: string[] } => {
  const manifests: BucketManifest[] = [];
  const unreadable: string[] = [];
  let entries: string[];
  try {
    entries = readdirSync(directory).filter((name) => name.endsWith(".json")).sort();
  } catch (error) {
    return { manifests, unreadable: [directory + ": " + (error instanceof Error ? error.message : String(error))] };
  }
  for (const name of entries) {
    try {
      manifests.push(JSON.parse(readFileSync(path.join(directory, name), "utf8")) as BucketManifest);
    } catch (error) {
      unreadable.push(name + ": " + (error instanceof Error ? error.message : String(error)));
    }
  }
  return { manifests, unreadable };
};

export default function azskillsBucket(pi: PiBucketApi, overrides: BucketPanelOverrides = {}): void {
  pi.registerCommand?.("azskills-bucket", {
    description:
      "Install the pinned third-party Pi packages: one panel with search, category tabs, and multi-select.",
    handler: async (_args, context) => {
      const bucketDir = overrides.bucketDir ?? mirrorPath(extensionRoots(import.meta.url), "bucket");
      const home = overrides.home ?? os.homedir();
      const piHome = overrides.piHome ?? path.join(home, ".pi", "agent");
      const { manifests, unreadable } = readManifestFiles(bucketDir);

      if (manifests.length === 0) {
        context.ui?.notify(
          "The packaged bucket is empty or unreadable" + (unreadable[0] === undefined ? "." : ": " + unreadable[0]),
          "error",
        );
        return;
      }
      if (context.mode !== "tui" || context.ui === undefined) {
        context.ui?.notify(
          "/azskills-bucket needs an interactive session. In this mode, run `pi install <spec>` for the pin you want; `node src/bucket.ts list` prints them.",
          "warning",
        );
        return;
      }

      const install = overrides.install ?? piInstaller();
      // Reads the module-level measure on every call, so a host package adopted after
      // this point is used without reopening the panel.
      const fit = (text: string, width: number): string => measure.truncateToWidth(text, width, "...");
      await context.ui.custom<void>((tui, theme, keybindings, done) => {
        let installed = installedIdentities(piHome);
        let state: PanelState = createPanelState();
        let rows: PanelRow[] = [];
        // One line per finished package, so every outcome stays readable after a run.
        let results: string[] = unreadable.map((entry) => "unreadable manifest: " + entry);
        // The live output of the install in flight, replaced as it moves on.
        let current = "";
        let live: string[] = [];
        let busy = false;
        // `a` is select-all, but it is also how a search can begin. The check is kept
        // provisional for exactly one keystroke: if the next key is a character, the
        // user was typing a search, so the checks are put back and the query starts
        // with that `a`. Without this, searching for "a..." would silently check the
        // whole bucket and a following Enter would install it.
        let provisional: { letter: string; checked: string[] } | null = null;

        const refresh = (): void => {
          rows = panelRows(manifests, installed, state);
          state = clampCursor(state, rows.length);
        };
        refresh();

        const say = (line: string): void => {
          results = [...results, line].slice(-RESULTS);
        };

        const runInstalls = async (): Promise<void> => {
          const chosen = checkedManifests(manifests, installed, state);
          if (chosen.length === 0) {
            say("Nothing is checked. Space checks a row, a checks everything the filter shows.");
            tui.requestRender();
            return;
          }
          busy = true;
          live = [];
          tui.requestRender();
          for (const [index, manifest] of chosen.entries()) {
            // One slot for the package in flight, so the finished results keep their
            // room on screen.
            current = "installing " + manifest.id + " (" + (index + 1) + "/" + chosen.length + ") " + manifest.install.spec;
            live = [];
            tui.requestRender();
            const outcome = await install(manifest.install.spec, (line) => {
              live = [...live, line].slice(-LIVE);
              tui.requestRender();
            });
            current = "";
            live = [];
            // A failure keeps its reason and the loop moves on, so one bad registry
            // does not withhold the rest of the bucket.
            say(
              outcome.ok
                ? "ok    " + manifest.id
                : "fail  " + manifest.id + ": " + fit(outcome.detail, 90),
            );
            tui.requestRender();
          }
          installed = installedIdentities(piHome);
          state = clearChecks(state);
          refresh();
          busy = false;
          say("Installed packages load at the next Pi start.");
          tui.requestRender();
        };

        const setState = (next: PanelState): void => {
          if (next === state) return;
          state = next;
          refresh();
          tui.requestRender();
        };

        const tabs = (): ReturnType<typeof panelTabs> => panelTabs(manifests, installed);

        const renderRow = (row: PanelRow, index: number, width: number): string => {
          const pointer = index === state.cursor ? ">" : " ";
          const box = row.checked ? "[x]" : "[ ]";
          // Both facts, always: the source type says where the package comes from and
          // the state says whether it is already here. Replacing one with the other
          // would leave an installed row unable to say what it is.
          const tags = "[" + row.category + "] " + row.source + " · " + (row.installed ? "installed" : "missing");
          // The id leads, because it is the name the manifest, the settings file and
          // `pi remove` all use; five of the nine display names differ from it.
          const body = pointer + " " + box + " " + rowLabel(row) + "  " + tags;
          const line = fit(body + "  " + row.description, width);
          if (row.installed) return theme.fg("dim", line);
          if (index === state.cursor) return theme.fg("accent", line);
          return line;
        };

        return {
          render(width: number): string[] {
            const lines: string[] = [];
            const checked = state.checked.length;
            const summary =
              panelSummary(rows, manifests) + (checked === 0 ? "" : " · " + checked + " checked");
            lines.push(theme.fg("accent", fit("Install third-party Pi packages", width)));
            lines.push(fit(summary, width));

            const activeTab = tabs().find((tab) => tab.id === state.category);
            const tabLine = tabs()
              .map((tab) => (tab.id === state.category ? "[" + tab.label + " " + tab.missing + "]" : tab.label + " " + tab.missing))
              .join("  ");
            lines.push(fit(tabLine, width));
            if (activeTab === undefined || activeTab.missing === 0) {
              lines.push(theme.fg("dim", fit("Every pin in this tab is installed.", width)));
            }

            const start = Math.max(0, Math.min(state.cursor - Math.floor(WINDOW / 2), rows.length - WINDOW));
            const end = Math.min(rows.length, start + WINDOW);
            if (start > 0) lines.push(theme.fg("dim", fit("  " + start + " more above", width)));
            for (let index = start; index < end; index += 1) {
              const row = rows[index];
              if (row === undefined) continue;
              lines.push(renderRow(row, index, width));
            }
            if (end < rows.length) lines.push(theme.fg("dim", fit("  " + (rows.length - end) + " more below", width)));
            if (rows.length === 0) lines.push(theme.fg("dim", fit("  no pin matches this search", width)));

            if (current !== "") lines.push(fit(current, width));
            for (const line of live) lines.push(theme.fg("dim", fit("  " + line, width)));
            for (const line of results) lines.push(theme.fg("dim", fit(line, width)));
            const query = state.query === "" ? "" : " search: " + state.query;
            lines.push(state.query === "" ? "" : fit(query, width));
            lines.push(
              theme.fg(
                "dim",
                fit(
                  busy
                    ? "installing... please wait"
                    : "space check · a all · ctrl+a all · tab category · 1-9 tab · type to search · enter install · esc close",
                  width,
                ),
              ),
            );
            return lines;
          },
          handleInput(data: string): void {
            if (busy) return;
            // Only the keystroke right after `a` can reinterpret it, so the provisional
            // mark never survives into an unrelated interaction.
            const afterSelectAll = provisional;
            provisional = null;
            if (keybindings.matches(data, "tui.select.up")) {
              setState(moveCursor(state, -1, rows.length));
              return;
            }
            if (keybindings.matches(data, "tui.select.down")) {
              setState(moveCursor(state, 1, rows.length));
              return;
            }
            if (keybindings.matches(data, "tui.select.confirm")) {
              void runInstalls();
              return;
            }
            if (keybindings.matches(data, "tui.select.cancel")) {
              // Escape clears the search first, so one key undoes a filter before it
              // throws away the panel.
              if (state.query !== "") {
                setState(setQuery(state, ""));
                return;
              }
              done(undefined);
              return;
            }
            if (data === "\t") {
              setState(cycleCategory(state, tabs(), 1));
              return;
            }
            if (data === "\u001b[Z") {
              setState(cycleCategory(state, tabs(), -1));
              return;
            }
            if (data === " ") {
              setState(toggleCheck(state, rows));
              return;
            }
            if (data === "\u0001") {
              // Ctrl+A is unconditional, so it survives a search that contains letters.
              setState(checkAllVisible(state, rows));
              return;
            }
            if ((data === "a" || data === "A") && state.query === "") {
              provisional = { letter: data, checked: [...state.checked] };
              setState(checkAllVisible(state, rows));
              return;
            }
            if (data.length === 1 && data >= "1" && data <= "9") {
              const tab = tabs()[Number(data) - 1];
              if (tab !== undefined) setState(setCategory(state, tab.id));
              return;
            }
            if (data === "\u007f" || data === "\b") {
              if (state.query === "") return;
              setState(setQuery(state, state.query.slice(0, -1)));
              return;
            }
            if (data.length === 1 && data >= " " && data <= "~") {
              // Typing after `a` means the search was starting all along, so undo the
              // provisional select-all and keep the letter as the query's first one.
              if (afterSelectAll === null) {
                setState(setQuery(state, state.query + data));
                return;
              }
              setState(setQuery({ ...state, checked: afterSelectAll.checked }, afterSelectAll.letter + data));
            }
          },
          invalidate(): void {
            // Rendering is derived from state on every call, so nothing is cached.
          },
        };
      });
    },
  });
}

/**
 * What runs the install. Pi re-enters its own entry script, so both halves default to
 * the process that is already running; a test points them at a script it controls.
 */
export interface PiInstallerOptions {
  /** The Pi CLI entry script. Defaults to the one running this session. */
  entry?: string;
  /** The interpreter that runs it. Defaults to the one running this session. */
  execPath?: string;
}

/**
 * The real installer: re-enter the Pi CLI with `install` and the pinned spec.
 *
 * Pi runs from `process.execPath` and its own entry script, so the same interpreter
 * that is running this session installs the package. Arguments are passed as an
 * array, so a spec is never parsed by a shell.
 */
export function piInstaller(options: PiInstallerOptions = {}): Installer {
  const entry = options.entry ?? process.argv[1];
  const execPath = options.execPath ?? process.execPath;
  return async (spec, onLine) => {
    if (entry === undefined || !existsSync(entry)) {
      return { ok: false, detail: "Cannot locate the Pi entry script; run: pi install " + spec };
    }
    return await new Promise<InstallOutcome>((resolve) => {
      let tail: string[] = [];
      const child = spawn(execPath, [entry, "install", spec], {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      });
      const collect = (chunk: Buffer): void => {
        for (const raw of String(chunk).split("\n")) {
          const line = raw.trim();
          if (line === "") continue;
          tail = [...tail, line].slice(-3);
          onLine(line);
        }
      };
      child.stdout?.on("data", collect);
      child.stderr?.on("data", collect);
      child.on("error", (error) => {
        resolve({ ok: false, detail: error.message });
      });
      child.on("close", (code) => {
        resolve({
          ok: code === 0,
          detail: code === 0 ? "" : (tail[tail.length - 1] ?? "exit code " + String(code)),
        });
      });
    });
  };
}
