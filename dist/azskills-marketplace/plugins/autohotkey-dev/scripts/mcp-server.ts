import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readSettings, settingsResult, updateSettings } from "./settings.ts";
import type { Settings } from "./settings.ts";
type Request = { id?: string | number; method?: string; params?: { protocolVersion?: string; name?: string; arguments?: Record<string, unknown> } };
type Store = { readSettings: () => Promise<Settings>; updateSettings: (changes: unknown) => Promise<Settings> };

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const manifestPath = path.join(root, ".codex-plugin", "plugin.json");
const supportedProtocols = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const settingsCapability = { readTool: "autohotkey_settings_read", updateTool: "autohotkey_settings_update" };
const capabilities = {
  tools: {},
  extensions: { "openai/settings": settingsCapability },
  experimental: { "openai/settings": settingsCapability },
};

const tools = [
  {
    name: "autohotkey_settings_read",
    title: "Read AutoHotkey executable settings",
    description: "Read the configured AutoHotkey v1 and v2 executable paths without changing settings.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    outputSchema: {
      type: "object",
      properties: {
        schema: { type: "object" },
        values: { type: "object", properties: { ahk_1_executable: { type: "string" }, ahk_2_executable: { type: "string" } } },
        layout: { type: "array" },
      },
      required: ["schema", "values", "layout"],
    },
  },
  {
    name: "autohotkey_settings_update",
    title: "Update AutoHotkey executable settings",
    description: "Save one or both AutoHotkey executable paths for this user. An empty path disables that version's runtime work.",
    inputSchema: {
      type: "object",
      properties: {
        set: {
          type: "object",
          properties: { ahk_1_executable: { type: "string" }, ahk_2_executable: { type: "string" } },
          minProperties: 1,
          additionalProperties: false,
        },
      },
      required: ["set"],
      additionalProperties: false,
    },
  },
];

export async function handleRequest(request: Request, store: Store = { readSettings, updateSettings }) {
  const id = request?.id;
  if (request?.method === "notifications/initialized" || request?.method === "notifications/cancelled") return null;
  if (request?.method === "initialize") {
    const requested = request.params?.protocolVersion;
    const version = requested && supportedProtocols.includes(requested) ? requested : supportedProtocols[0]!;
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    return { jsonrpc: "2.0", id, result: { protocolVersion: version, capabilities, serverInfo: { name: "autohotkey-dev", version: manifest.version } } };
  }
  if (request?.method === "ping") return { jsonrpc: "2.0", id, result: {} };
  if (request?.method === "tools/list") return { jsonrpc: "2.0", id, result: { tools } };
  if (request?.method === "tools/call") {
    const { name, arguments: args = {} } = request.params ?? {};
    try {
      let data: unknown;
      if (name === "autohotkey_settings_read") {
        if (Object.keys(args).length > 0) throw new Error("Reading AutoHotkey settings takes no arguments.");
        data = settingsResult(await store.readSettings());
      } else if (name === "autohotkey_settings_update") {
        if (Object.keys(args).length !== 1 || !Object.hasOwn(args, "set")) throw new Error("Updating AutoHotkey settings requires only a set object.");
        data = { values: await store.updateSettings(args.set) };
      } else {
        return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "Unknown tool." }], isError: true } };
      }
      return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data, isError: false } };
    } catch (error) {
      return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }], isError: true } };
    }
  }
  if (id !== undefined) return { jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found." } };
  return null;
}

async function main() {
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of input) {
    if (!line.trim()) continue;
    let request;
    try {
      request = JSON.parse(line) as Request;
      const response = await handleRequest(request);
      if (response) process.stdout.write(`${JSON.stringify(response)}\n`);
    } catch (error) {
      if (request?.id !== undefined) process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: request.id, error: { code: -32603, message: error instanceof Error ? error.message : String(error) } })}\n`);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main();
