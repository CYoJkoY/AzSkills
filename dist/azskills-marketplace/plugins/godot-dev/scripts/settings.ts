import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

const settingsRoot = process.env.APPDATA
  ?? process.env.XDG_CONFIG_HOME
  ?? (process.platform === "darwin" ? path.join(os.homedir(), "Library", "Application Support") : path.join(os.homedir(), ".config"));
export const SETTINGS_FILE = path.join(settingsRoot, "AzSkills", "GodotDev", "settings.json");

export const DEFAULTS = Object.freeze({ godot_3_executable: "", godot_4_executable: "" });
export type Settings = { godot_3_executable: string; godot_4_executable: string };
export type SettingsReader = () => Promise<Settings>;

export const PROPERTIES = Object.freeze({
  godot_3_executable: {
    type: "string",
    title: "Godot 3.x 可执行文件",
    description: "Godot 3.x 可执行文件的完整路径；留空表示当前不需要此版本，不搜索 PATH 或系统；不要下载或安装 Godot，不可用时仅做静态检查。",
  },
  godot_4_executable: {
    type: "string",
    title: "Godot 4.x 可执行文件",
    description: "Godot 4.x 可执行文件的完整路径；留空表示当前不需要此版本，不搜索 PATH 或系统；不要下载或安装 Godot，不可用时仅做静态检查。",
  },
});

export async function readSettings(file = SETTINGS_FILE) {
  let stored: unknown;
  try {
    stored = JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return { ...DEFAULTS };
    throw new Error(`Cannot read Godot settings at ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
  return { ...DEFAULTS, ...validate(stored) };
}

export async function updateSettings(changes: unknown, file = SETTINGS_FILE) {
  const validated = validate(changes);
  if (Object.keys(validated).length === 0) throw new Error("Choose at least one Godot executable path to update.");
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
    schema: { type: "object", properties: PROPERTIES, required: Object.keys(PROPERTIES) },
    values,
    layout: [{
      kind: "group",
      title: "Godot 可执行文件",
      items: Object.keys(PROPERTIES).map((property) => ({ kind: "property", property })),
    }],
  };
}

function validate(value: unknown): Partial<Settings> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Godot settings must be an object.");
  }
  const entries = Object.entries(value);
  for (const [key, item] of entries) {
    if (!Object.hasOwn(DEFAULTS, key)) throw new Error(`Unknown Godot setting: ${key}`);
    if (typeof item !== "string" || item.includes("\0")) throw new Error(`${key} must be a valid path string.`);
  }
  return Object.fromEntries(entries.map(([key, item]) => [key, String(item).trim()]));
}
