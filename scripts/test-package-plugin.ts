import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildPlugin,
  marketplaceManifest,
  packageMarketplace,
  publishClaudeMarketplace,
  publishRepositoryMarketplace,
} from "./package-plugin.ts";
import { claudeMarketplaceManifest, claudeMcpManifest } from "./claude-plugin.ts";
import { errorCode, readJson } from "./runtime.ts";
import { writeZip } from "./zip-bundle.ts";
import type { PluginCatalog, SkillCatalog } from "./types.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Every `statusMessage` string in a nested hook manifest, in document order. */
function statusMessages(value: unknown, into: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) statusMessages(item, into);
  } else if (value !== null && typeof value === "object") {
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      if (key === "statusMessage" && typeof inner === "string") into.push(inner);
      else statusMessages(inner, into);
    }
  }
  return into;
}
const temp = await mkdtemp(path.join(tmpdir(), "azskills-package-"));
const exists = async (file: string): Promise<boolean> =>
  stat(file).then(() => true).catch((error: unknown) => {
    if (errorCode(error) === "ENOENT") return false;
    throw error;
  });

const fileBytes = async (file: string): Promise<Uint8Array> => readFile(file);
const listFiles = async (directory: string): Promise<string[]> => {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await listFiles(file)));
    else if (entry.isFile()) files.push(file);
    else throw new Error("Unexpected marketplace entry: " + file);
  }
  return files.sort();
};

try {
  const catalog = await readJson<PluginCatalog>(path.join(root, "catalog/plugins.json"));
  const registry = await readJson<SkillCatalog>(path.join(root, "skills.json"));
  const built = await packageMarketplace(root, path.join(temp, "marketplace"));

  const committedMarketplace = path.join(root, "dist/azskills-marketplace");
  const builtFiles = await listFiles(built.marketplace);
  const committedFiles = await listFiles(committedMarketplace);
  assert.deepEqual(
    builtFiles.map((file) => path.relative(built.marketplace, file)),
    committedFiles.map((file) => path.relative(committedMarketplace, file)),
    "Committed marketplace file list must match a fresh build",
  );
  for (const file of builtFiles) {
    const relative = path.relative(built.marketplace, file);
    assert.deepEqual(
      await fileBytes(file),
      await fileBytes(path.join(committedMarketplace, relative)),
      "Committed marketplace file must match a fresh build: " + relative,
    );
  }

  assert.equal(built.plugins.length, catalog.plugins.length);
  assert.equal(registry.modules.length, 16);

  const manifest = JSON.parse(await readFile(path.join(built.marketplace, ".agents/plugins/marketplace.json"), "utf8")) as {
    name: string;
    plugins: { name: string; source: { path: string } }[];
  };
  assert.equal(manifest.name, "azskills");
  assert.deepEqual(manifest.plugins.map((entry) => entry.name), catalog.plugins.map((entry) => entry.id));
  for (const entry of manifest.plugins) {
    assert.equal(entry.source.path, "./plugins/" + entry.name);
    assert.equal(await exists(path.join(built.marketplace, entry.source.path, ".codex-plugin/plugin.json")), true);
  }

  for (const plugin of built.plugins) {
    const pluginRoot = plugin.directory;
    const pluginManifest = JSON.parse(await readFile(path.join(pluginRoot, ".codex-plugin/plugin.json"), "utf8")) as {
      name: string;
      version: string;
      description?: string;
      license?: string;
      hooks?: string;
      mcpServers?: string;
      interface?: { composerIcon?: string };
    };
    assert.equal(pluginManifest.name, plugin.id);
    const entry = catalog.plugins.find((candidate) => candidate.id === plugin.id);
    assert.ok(entry);
    assert.equal(pluginManifest.version, entry.version);
    if (entry.kind === "module") {
      const skill = path.join(pluginRoot, "skills", plugin.id, "SKILL.md");
      assert.equal(await exists(skill), true);
      const text = await readFile(skill, "utf8");
      assert.match(text, new RegExp("^---\\nname: " + plugin.id + "\\n", "m"));
      const members = entry.modules ?? [];
      assert.ok(members.length > 0, "Module plugin must own at least one module: " + plugin.id);
      for (const member of members) {
        assert.ok(text.includes("../../references/modules/" + member + ".md"), "Router must link module " + member);
        assert.equal(await exists(path.join(pluginRoot, "references/modules", member + ".md")), true);
      }
      if (plugin.id === "design") assert.equal(await exists(path.join(pluginRoot, "SKILL-SYSTEM.md")), true);
      if (plugin.id === "design") {
        assert.equal(await exists(path.join(pluginRoot, "ui-motion/references/review.md")), true);
        assert.equal(await exists(path.join(pluginRoot, "ui-motion/references/svg-animation.md")), true);
      }
      if (plugin.id === "writing") {
        assert.equal(await exists(path.join(pluginRoot, "references/modules/readme-craft.md")), true);
        assert.equal(await exists(path.join(pluginRoot, "references/modules/steam-mod-page.md")), true);
      }
    } else {
      const skills = entry.skills ?? [entry.id];
      assert.ok(skills.length > 0, "Standalone plugin must declare at least one skill: " + plugin.id);
      for (const skill of skills) {
        assert.equal(await exists(path.join(pluginRoot, "skills", skill, "SKILL.md")), true, "Standalone skill must ship: " + plugin.id + "/" + skill);
      }
      const composerIcon = pluginManifest.interface?.composerIcon;
      assert.ok(typeof composerIcon === "string" && composerIcon.length > 0, "Standalone plugin needs interface.composerIcon");
      assert.equal(await exists(path.resolve(pluginRoot, composerIcon)), true);
    }
    if (pluginManifest.mcpServers !== undefined) {
      const serverFile = path.resolve(pluginRoot, pluginManifest.mcpServers);
      assert.ok(serverFile.startsWith(pluginRoot + path.sep), "MCP manifest must stay inside the plugin");
      assert.equal(await exists(serverFile), true);
      if (entry.mcpServers !== undefined) assert.equal(pluginManifest.mcpServers, "./" + entry.mcpServers);
      const servers = JSON.parse(await readFile(serverFile, "utf8")) as {
        mcpServers?: Record<string, { command?: string; args?: string[] }>;
      };
      const ids = Object.keys(servers.mcpServers ?? {});
      assert.ok(ids.length > 0, "MCP manifest must declare a server: " + plugin.id);
      for (const id of ids) {
        const server = servers.mcpServers?.[id];
        assert.ok(server !== undefined && (server.command ?? "").length > 0, "MCP server needs a command: " + id);
        for (const arg of server.args ?? []) {
          const target = /\$\{PLUGIN_ROOT\}\/([^"]+)/.exec(arg);
          if (target === null) continue;
          const targetPath = target[1];
          assert.ok(targetPath, "MCP server argument must name a target: " + arg);
          assert.equal(await exists(path.join(pluginRoot, targetPath)), true, "MCP target must ship with its plugin: " + targetPath);
        }
      }
    }
    if (entry.hooks !== null) {
      assert.equal(await exists(path.join(pluginRoot, entry.hooks)), true);
      assert.equal(pluginManifest.hooks, "./" + entry.hooks);
      const hooksJson = JSON.parse(await readFile(path.join(pluginRoot, entry.hooks), "utf8")) as {
        hooks?: Record<string, Array<{ hooks?: Array<{ command?: string }> }>>;
      };
      const commands: string[] = [];
      for (const groups of Object.values(hooksJson.hooks ?? {})) {
        for (const group of groups) {
          for (const hook of group.hooks ?? []) {
            if (hook.command) commands.push(hook.command);
          }
        }
      }
      assert.ok(commands.length > 0, "Hook manifest must declare a command: " + entry.hooks);
      for (const command of commands) {
        const target = /\$\{PLUGIN_ROOT\}\/([^"]+)/.exec(command);
        assert.ok(target, "Hook command must resolve through PLUGIN_ROOT: " + command);
        const targetPath = target[1];
        assert.ok(targetPath, "Hook command must name a target: " + command);
        assert.equal(await exists(path.join(pluginRoot, targetPath)), true, "Hook target must ship with its plugin: " + targetPath);
      }
    }
    assert.equal(await exists(path.join(pluginRoot, "codex-plugin/hooks/session-start.ts")), false, "Routing hook must not ship");
    assert.equal(await exists(path.join(pluginRoot, "codex-plugin/hooks/hooks.json")), false, "Monolithic hook manifest must not ship");
    assert.equal(await exists(path.join(pluginRoot, "skills/azskills")), false, "Single azskills entry must not ship");

    // The same directory also installs in Claude Code, so the projection has to
    // be present, agree with the Codex manifest, and use that host's root variable.
    const claudeManifest = JSON.parse(await readFile(path.join(pluginRoot, ".claude-plugin/plugin.json"), "utf8")) as {
      name: string;
      version: string;
      description: string;
      license: string;
    };
    assert.equal(claudeManifest.name, plugin.id);
    assert.equal(claudeManifest.version, entry.version);
    assert.equal(claudeManifest.license, pluginManifest.license ?? "MIT");
    assert.equal(claudeManifest.description, pluginManifest.description, "Both manifests must agree: " + plugin.id);
    const claudeHooks = path.join(pluginRoot, "hooks/hooks.json");
    assert.equal(await exists(claudeHooks), entry.hooks !== null, "Claude hook file presence must follow the catalog: " + plugin.id);
    if (entry.hooks !== null) {
      const text = await readFile(claudeHooks, "utf8");
      assert.equal(text.includes("${PLUGIN_ROOT}"), false, "Claude hooks must not keep the Codex variable: " + plugin.id);
      assert.ok(text.includes("${CLAUDE_PLUGIN_ROOT}"), "Claude hooks must resolve through CLAUDE_PLUGIN_ROOT: " + plugin.id);
      const sourceMessages = statusMessages(JSON.parse(await readFile(path.join(pluginRoot, entry.hooks), "utf8")));
      assert.ok(sourceMessages.length > 0, "the source hook manifest carries a progress message: " + plugin.id);
      assert.deepEqual(
        statusMessages(JSON.parse(text)),
        sourceMessages,
        "the projection keeps every statusMessage in order: " + plugin.id,
      );
      type HookHandler = { command?: string; args?: string[] };
      const claudeHookCommands = (JSON.parse(text) as { hooks?: Record<string, Array<{ hooks?: HookHandler[] }>> }).hooks ?? {};
      for (const groups of Object.values(claudeHookCommands)) {
        for (const group of groups) {
          for (const hook of group.hooks ?? []) {
            assert.equal(hook.command, "node", "Claude handlers must use exec form: " + plugin.id);
            assert.ok((hook.args?.length ?? 0) >= 1, "Claude handlers must pass the script as an argument: " + plugin.id);
            const target = /\$\{CLAUDE_PLUGIN_ROOT\}\/(.+)/.exec(hook.args?.[0] ?? "");
            assert.ok(target !== null, "Claude hook args must resolve through CLAUDE_PLUGIN_ROOT: " + plugin.id);
            assert.equal(await exists(path.join(pluginRoot, target?.[1] ?? "")), true, "Claude hook target must ship with its plugin: " + target?.[1]);
          }
        }
      }
    }
    const claudeMcp = path.join(pluginRoot, ".mcp.json");
    assert.equal(await exists(claudeMcp), entry.mcpServers !== undefined, "Claude MCP file presence must follow the catalog: " + plugin.id);
    if (entry.mcpServers !== undefined) {
      // The projection is a translation, not a copy: compare it against the
      // translation of the source manifest so no Codex-only key survives and no
      // root variable keeps its Codex spelling. A server that launches an
      // external command carries no root variable at all, so presence is not
      // asserted here; any argument that does name one must resolve.
      const sourceMcp: unknown = JSON.parse(await readFile(path.join(pluginRoot, entry.mcpServers), "utf8"));
      const projectedMcp = JSON.parse(await readFile(claudeMcp, "utf8")) as {
        mcpServers?: Record<string, Record<string, unknown>>;
      };
      assert.deepEqual(
        projectedMcp,
        claudeMcpManifest(sourceMcp),
        "Claude MCP projection must translate the Codex manifest: " + plugin.id,
      );
      const servers = Object.entries(projectedMcp.mcpServers ?? {});
      assert.ok(servers.length > 0, "Claude MCP projection must declare a server: " + plugin.id);
      for (const [id, server] of servers) {
        assert.equal(server.startup_timeout_sec, undefined, "startup_timeout_sec is Codex-only: " + id);
        assert.ok(typeof server.command === "string" && server.command.length > 0, "Claude MCP server needs a command: " + id);
        for (const arg of Array.isArray(server.args) ? server.args : []) {
          if (typeof arg !== "string") continue;
          assert.equal(arg.includes("${PLUGIN_ROOT}"), false, "Claude MCP args must not keep the Codex variable: " + id);
          const target = /\$\{CLAUDE_PLUGIN_ROOT\}\/(.+)/.exec(arg);
          if (target !== null) {
            assert.equal(await exists(path.join(pluginRoot, target[1] ?? "")), true, "Claude MCP target must ship with its plugin: " + target[1]);
          }
        }
      }
    }

    const icon = entry.kind === "module"
      ? (entry.icon ?? "codex-plugin/assets/icon.svg")
      : (pluginManifest.interface?.composerIcon ?? "assets/icon.svg");
    assert.equal(await exists(path.join(pluginRoot, icon)), true);
  }

  assert.equal(built.plugins.some((plugin) => plugin.id === "operations"), false, "operations folds into engineering");

  // The marketplace itself has to be installable in [CC], and every
  // source has to resolve to a built plugin.
  const builtClaudeMarketplace = JSON.parse(
    await readFile(path.join(built.marketplace, ".claude-plugin/marketplace.json"), "utf8"),
  ) as { name: string; owner?: { name?: string }; plugins: { name: string; source: string }[] };
  assert.deepEqual(builtClaudeMarketplace, claudeMarketplaceManifest(catalog, ""));
  assert.equal(builtClaudeMarketplace.name, "azskills");
  assert.equal(builtClaudeMarketplace.owner?.name, "AzSkills");
  assert.deepEqual(builtClaudeMarketplace.plugins.map((item) => item.name), catalog.plugins.map((item) => item.id));
  for (const item of builtClaudeMarketplace.plugins) {
    assert.ok(item.source.startsWith("./plugins/"), "Claude marketplace source must stay relative: " + item.source);
    assert.equal(await exists(path.join(built.marketplace, item.source, ".claude-plugin/plugin.json")), true);
  }

  const engineering = built.plugins.find((plugin) => plugin.id === "engineering");
  assert.ok(engineering);
  assert.equal(await exists(path.join(engineering.directory, "codex-plugin/hooks/engineering-hooks.json")), true);
  assert.equal(await exists(path.join(engineering.directory, "codex-plugin/taste/hooks/steer.ts")), true);
  assert.equal(await exists(path.join(engineering.directory, "codex-plugin/taste/hooks/local-tools.ts")), true);
  assert.equal(await exists(path.join(engineering.directory, "codex-plugin/taste/prompts/user-steer.md")), true);
  assert.equal(await exists(path.join(engineering.directory, "codex-plugin/taste/recipe/main.md")), true);
  assert.equal(await exists(path.join(engineering.directory, "scripts/runtime.ts")), true);
  // Godot 3.x is now its own plugin, so engineering must stop shipping it.
  assert.equal(await exists(path.join(engineering.directory, "codex-plugin/hooks/godot3-guard.ts")), false, "Godot guard must move to godot-3-dev");
  assert.equal(await exists(path.join(engineering.directory, "godot-3-dev/scripts/check-godot-3x.ts")), false, "Godot checker must move to godot-3-dev");
  assert.equal(await exists(path.join(engineering.directory, "godot-3-dev/references/api-3.6.json")), false, "Godot API snapshot must move to godot-3-dev");

  const engineeringHooks = JSON.parse(
    await readFile(path.join(engineering.directory, "codex-plugin/hooks/engineering-hooks.json"), "utf8"),
  ) as { hooks: Record<string, Array<{ matcher?: string; hooks: Array<{ command: string }> }>> };
  for (const event of ["SessionStart", "UserPromptSubmit", "SubagentStart"]) {
    assert.ok(engineeringHooks.hooks[event]?.some((group) => group.hooks.some((hook) => hook.command.includes("taste/hooks/steer.ts"))), "engineering must keep the taste " + event + " steer");
  }
  assert.equal(JSON.stringify(engineeringHooks).includes("godot3-guard.ts"), false, "engineering hooks must not mention godot3-guard.ts");
  assert.ok(engineeringHooks.hooks.PostToolUse?.some((group) => group.matcher?.includes("wait_agent") && group.hooks.some((hook) => hook.command.includes("taste/hooks/steer.ts"))), "engineering must keep the taste agent-result steer");

  const godot = built.plugins.find((plugin) => plugin.id === "godot-3-dev");
  assert.ok(godot);
  assert.equal(await exists(path.join(godot.directory, "codex-plugin/hooks/godot-3-dev-hooks.json")), true);
  assert.equal(await exists(path.join(godot.directory, "codex-plugin/hooks/godot3-guard.ts")), true);
  assert.equal(await exists(path.join(godot.directory, "scripts/check-godot-3x.ts")), true);
  assert.equal(await exists(path.join(godot.directory, "scripts/godot3-lexical.ts")), true);
  assert.equal(await exists(path.join(godot.directory, "references/api-3.6.json")), true);
  const godotHooks = JSON.parse(
    await readFile(path.join(godot.directory, "codex-plugin/hooks/godot-3-dev-hooks.json"), "utf8"),
  ) as { hooks: Record<string, Array<{ matcher?: string; hooks: Array<{ command: string }> }>> };
  assert.ok(godotHooks.hooks.PreToolUse?.some((group) => group.hooks.some((hook) => hook.command.includes("godot3-guard.ts"))), "godot-3-dev must ship the Godot guard");
  assert.ok(godotHooks.hooks.PostToolUse?.some((group) => group.hooks.some((hook) => hook.command.includes("godot3-guard.ts"))), "godot-3-dev must ship the Godot verifier");

  const scriptCat = built.plugins.find((plugin) => plugin.id === "scriptcat-mod-dev");
  assert.ok(scriptCat);
  for (const skill of ["sctl", "scriptcat-userscript"]) {
    assert.equal(await exists(path.join(scriptCat.directory, "skills", skill, "SKILL.md")), true, "scriptcat-mod-dev must ship skill " + skill);
  }
  assert.equal(await exists(path.join(scriptCat.directory, "codex-plugin/hooks/scriptcat-intent.ts")), true);
  assert.equal(await exists(path.join(scriptCat.directory, "codex-plugin/hooks/scriptcat-guard.ts")), true);
  assert.equal(await exists(path.join(built.marketplace, "plugins/sctl")), false, "the retired sctl plugin must not ship");

  const zipRoot = path.join(temp, "zips");
  for (const plugin of built.plugins) {
    const archive = path.join(zipRoot, plugin.id + ".zip");
    const result = await writeZip(plugin.directory, archive);
    assert.ok(result.files > 0);
    const signature = await readFile(archive);
    assert.deepEqual([...signature.subarray(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
  }
  const archives = await readdir(zipRoot);
  assert.equal(archives.length, catalog.plugins.length);

  const skillView = path.join(temp, "skill-view");
  const skillBuild = await buildPlugin(root, "design", skillView, "skill");
  assert.equal(skillBuild.skillEntry, path.join(skillView, "SKILL.md"));
  const skillText = await readFile(path.join(skillView, "SKILL.md"), "utf8");
  assert.ok(skillText.includes("(references/modules/ui-design.md)"));
  assert.equal(await exists(path.join(skillView, ".codex-plugin")), false);
  assert.equal(await exists(path.join(skillView, "references/modules/ui-design.md")), true);
  assert.equal(await exists(path.join(skillView, "SKILL-SYSTEM.md")), true);

  // Standalone plugins are copied as authored, so a throwaway fixture
  // repository keeps that branch covered next to the module build.
  const fixtureRoot = path.join(temp, "fixture-repo");
  const fixturePlugin = path.join(fixtureRoot, "plugins/hook-fixture");
  await mkdir(path.join(fixturePlugin, ".codex-plugin"), { recursive: true });
  await mkdir(path.join(fixtureRoot, "catalog"), { recursive: true });
  await writeFile(
    path.join(fixtureRoot, "catalog/plugins.json"),
    JSON.stringify({
      schemaVersion: catalog.schemaVersion,
      marketplace: catalog.marketplace,
      plugins: [{ id: "hook-fixture", kind: "standalone", version: "0.0.0", source: "plugins/hook-fixture", description: "Hook fixture." }],
    }),
  );
  await writeFile(path.join(fixtureRoot, "skills.json"), JSON.stringify({ version: registry.version }));
  await writeFile(path.join(fixturePlugin, ".codex-plugin/plugin.json"), JSON.stringify({ name: "hook-fixture", version: "0.0.0" }));
  const standalone = await buildPlugin(fixtureRoot, "hook-fixture", path.join(temp, "standalone-plugin"));
  assert.equal(standalone.kind, "standalone");
  assert.equal(
    JSON.parse(await readFile(path.join(temp, "standalone-plugin/.codex-plugin/plugin.json"), "utf8")).version,
    "0.0.0",
  );
  await assert.rejects(buildPlugin(fixtureRoot, "hook-fixture", path.join(temp, "standalone-skill"), "skill"), /install as Codex plugins/);
  await assert.rejects(buildPlugin(root, "unknown-plugin", path.join(temp, "unknown")), /Unknown plugin/);

  const repositoryManifest = await publishRepositoryMarketplace(root, path.join(root, "dist/azskills-marketplace"));
  assert.equal(repositoryManifest, path.join(root, ".agents/plugins/marketplace.json"));
  const committedManifest = JSON.parse(await readFile(repositoryManifest, "utf8")) as Record<string, unknown>;
  const committedExpected = marketplaceManifest(catalog, "dist/azskills-marketplace");
  assert.deepEqual(committedManifest, committedExpected);
  await assert.rejects(publishRepositoryMarketplace(root, temp), /inside the repository/);

  const claudeRepositoryManifest = await publishClaudeMarketplace(root, path.join(root, "dist/azskills-marketplace"));
  assert.equal(claudeRepositoryManifest, path.join(root, ".claude-plugin/marketplace.json"));
  assert.deepEqual(
    JSON.parse(await readFile(claudeRepositoryManifest, "utf8")),
    claudeMarketplaceManifest(catalog, "dist/azskills-marketplace"),
  );
  await assert.rejects(publishClaudeMarketplace(root, temp), /inside the repository/);

  console.log("Plugin packaging tests passed: " + built.plugins.length + " self-contained plugins, marketplace entries, hook assets, skill views, deterministic archives, repository manifest, Claude plugin projection, and no routing hook.");
} finally {
  await rm(temp, { recursive: true, force: true });
}
