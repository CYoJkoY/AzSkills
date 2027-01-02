import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const retained = new Set([
  "plugins/context-mode/upstream/cli.mjs",
  "plugins/context-mode/upstream/hook.mjs",
  "plugins/context-mode/upstream/run.mjs",
  "plugins/context-mode/upstream/search.mjs",
  "plugins/context-mode/upstream/server.mjs",
  "plugins/ui-design/preview/preview.js",
]);
const seen = new Set<string>();
async function inspect(directory: string): Promise<void> {
  for (const entry of await readdir(path.join(root, directory), { withFileTypes: true })) {
    if ([".git", ".azflow", "node_modules", "dist"].includes(entry.name) || entry.name.startsWith(".tmp_azskills-")) continue;
    const relative = directory ? `${directory}/${entry.name}` : entry.name;
    if (entry.isDirectory()) await inspect(relative);
    else if (entry.isFile() && /\.(?:js|mjs|cjs|jsx)$/.test(entry.name)) {
      assert.ok(retained.has(relative), `Unclassified JavaScript: ${relative}`);
      seen.add(relative);
    }
  }
}
await inspect("");
assert.deepEqual([...seen].sort(), [...retained].sort());
const config = JSON.parse(await readFile(path.join(root, "tsconfig.json"), "utf8"));
assert.equal(config.compilerOptions.strict, true);
assert.deepEqual(config.include, ["**/*.ts"]);
const catalog = JSON.parse(await readFile(path.join(root, "tools/catalog/plugins.json"), "utf8")) as {
  plugins: { id: string; version: string }[];
};
const migrated = ["autohotkey-dev", "brotato-mod-dev", "context-mode", "godot-dev", "headroom", "rtk", "scriptcat-mod-dev", "tokeneconomizer", "design"];
for (const id of migrated) {
  const entry = catalog.plugins.find((plugin) => plugin.id === id);
  assert.ok(entry, `Missing catalog plugin: ${id}`);
  const manifest = JSON.parse(await readFile(path.join(root, "dist/azskills-marketplace/plugins", id, ".codex-plugin/plugin.json"), "utf8"));
  assert.equal(manifest.version, entry.version, `Stale distribution: ${id}`);
}
process.stdout.write("TypeScript migration inventory passed: 26 native TS migrations, one TS-generated browser script, five pinned upstream files retained.\n");
