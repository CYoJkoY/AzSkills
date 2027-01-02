import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

const settingsRoot = process.env.APPDATA
  ?? process.env.XDG_CONFIG_HOME
  ?? (process.platform === "darwin" ? path.join(os.homedir(), "Library", "Application Support") : path.join(os.homedir(), ".config"));
export const SETTINGS_FILE = path.join(settingsRoot, "AzSkills", "AutoHotkeyDev", "settings.json");

export const DEFAULTS = Object.freeze({ ahk_1_executable: "", ahk_2_executable: "" });
export const EXECUTABLE_KEYS = Object.freeze({ 1: "ahk_1_executable", 2: "ahk_2_executable" });
export type Settings = { ahk_1_executable: string; ahk_2_executable: string };
export type SettingsReader = () => Promise<Settings>;

export function isExecutablePath(value: string) {
  return path.isAbsolute(value) && (process.platform !== "win32" || path.parse(value).root.length > 1)
    && path.extname(value).toLowerCase() === ".exe";
}

export const PROPERTIES = Object.freeze({
  ahk_1_executable: {
    type: "string",
    title: "AutoHotkey v1 executable",
    description: "Absolute path to the AutoHotkey v1 executable. Leave blank when v1 is not currently needed; the plugin never searches the system for it.",
  },
  ahk_2_executable: {
    type: "string",
    title: "AutoHotkey v2 executable",
    description: "Absolute path to the AutoHotkey v2 executable. Leave blank when v2 is not currently needed; the plugin never searches the system for it.",
  },
});

export async function readSettings(file = SETTINGS_FILE) {
  let stored: unknown;
  try {
    stored = JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return { ...DEFAULTS };
    throw new Error(`Cannot read AutoHotkey settings at ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
  return { ...DEFAULTS, ...validate(stored) };
}

export async function updateSettings(changes: unknown, file = SETTINGS_FILE) {
  const validated = validate(changes);
  if (Object.keys(validated).length === 0) throw new Error("Choose at least one AutoHotkey executable path to update.");
  const values = { ...(await readSettings(file)), ...validated };
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, `${JSON.stringify(values, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch((error) => {
      if (!error || typeof error !== "object" || !("code" in error) || error.code !== "ENOENT") throw error;
    });
  }
  return values;
}

export function settingsResult(values: Settings) {
  return {
    schema: { type: "object", properties: PROPERTIES },
    values,
    layout: [{
      kind: "group",
      title: "AutoHotkey executables",
      items: Object.keys(PROPERTIES).map((property) => ({ kind: "property", property })),
    }],
  };
}

function validate(value: unknown): Partial<Settings> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("AutoHotkey settings must be an object.");
  }
  const entries = Object.entries(value);
  for (const [key, item] of entries) {
    if (!Object.hasOwn(DEFAULTS, key)) throw new Error(`Unknown AutoHotkey setting: ${key}`);
    if (typeof item !== "string" || /[\x00-\x1f]/.test(item)) throw new Error(`${key} must be a valid path string.`);
    if (item.trim() && !isExecutablePath(item.trim())) throw new Error(`${key} must be an absolute .exe path or blank.`);
  }
  return Object.fromEntries(entries.map(([key, item]) => [key, String(item).trim()]));
}
