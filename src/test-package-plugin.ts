import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildPlugin,
  marketplaceManifest,
  packageMarketplace,
  publishRepositoryMarketplace,
  readRepositoryManifest,
} from "./package-plugin.ts";
import { errorCode, readJson } from "./runtime.ts";
import { writeZip } from "./zip-bundle.ts";
import type { PluginCatalog, SkillCatalog } from "./types.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const browserBundle = await readFile(path.join(root, "plugins/ui-design/preview/preview.js"));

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
  const protectedOutput = path.join(temp, "protected-output");
  const protectedMarketplace = path.join(protectedOutput, "azskills-marketplace");
  const protectedZip = path.join(protectedOutput, "zips");
  const protectedFile = path.join(protectedMarketplace, "keep.txt");
  await mkdir(protectedMarketplace, { recursive: true });
  await mkdir(protectedZip, { recursive: true });
  await writeFile(protectedFile, "user data\n", "utf8");
  const refresh = spawnSync(process.execPath, [path.join(root, "src/package-plugin.ts"), "--output", protectedOutput, "--refresh"], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
  });
  assert.notEqual(refresh.status, 0, "refresh must refuse recursive deletion of existing output");
  assert.match(refresh.stderr, /--refresh is disabled/);
  assert.equal(await readFile(protectedFile, "utf8"), "user data\n", "refused refresh preserves existing output");

  const catalog = await readJson<PluginCatalog>(path.join(root, "tools/catalog/plugins.json"));
  const registry = await readJson<SkillCatalog>(path.join(root, "skills.json"));
  const built = await packageMarketplace(root, path.join(temp, "marketplace"));
  assert.deepEqual(await readFile(path.join(built.marketplace, "plugins/engineering/plugins/ui-design/preview/preview.js")), browserBundle, "packager must use the current TypeScript-generated browser script");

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
  assert.equal(registry.modules.length, 18);

  assert.equal(await exists(path.join(built.marketplace, ".agents/plugins/marketplace.json")), false);
  const manifest = JSON.parse(await readRepositoryManifest(root)) as {
    name: string;
    plugins: { name: string; source: { path: string } }[];
  };
  assert.equal(manifest.name, "azskills");
  assert.deepEqual(manifest.plugins.map((entry) => entry.name), catalog.plugins.map((entry) => entry.id));
  for (const entry of manifest.plugins) {
    assert.equal(entry.source.path, "./dist/azskills-marketplace/plugins/" + entry.name);
    assert.equal(await exists(path.join(root, entry.source.path, ".codex-plugin/plugin.json")), true);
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
        assert.ok(text.includes("../../skills/modules/" + member + ".md"), "Router must link module " + member);
        assert.equal(await exists(path.join(pluginRoot, "skills/modules", member + ".md")), true);
      }
      if (plugin.id === "design") assert.equal(await exists(path.join(pluginRoot, "skills", "SKILL-SYSTEM.md")), true);
      if (plugin.id === "design") {
        assert.equal(await exists(path.join(pluginRoot, "plugins/ui-motion/references/review.md")), true);
        assert.equal(await exists(path.join(pluginRoot, "plugins/ui-motion/references/svg-animation.md")), true);
        for (const file of ["references/default-ui-baseline.md", "references/ui-benchmark.md", "references/apple-inspired-ui.md", "preview/index.html", "preview/baseline.css", "preview/preview.js"]) {
          assert.equal(await exists(path.join(pluginRoot, "plugins/ui-design", file)), true, "Design must ship " + file);
        }
      }
      if (plugin.id === "writing") {
        assert.equal(await exists(path.join(pluginRoot, "skills/modules/readme-craft.md")), true);
        assert.equal(await exists(path.join(pluginRoot, "skills/modules/steam-mod-page.md")), true);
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
        if (target === null) continue;
        const targetPath = target[1];
        assert.ok(targetPath, "Hook command must name a target: " + command);
        assert.equal(await exists(path.join(pluginRoot, targetPath)), true, "Hook target must ship with its plugin: " + targetPath);
      }
    }
    assert.equal(await exists(path.join(pluginRoot, "plugins/codex-plugin/hooks/session-start.ts")), false, "Routing hook must not ship");
    assert.equal(await exists(path.join(pluginRoot, "plugins/codex-plugin/hooks/hooks.json")), false, "Monolithic hook manifest must not ship");
    assert.equal(await exists(path.join(pluginRoot, "skills/azskills")), false, "Single azskills entry must not ship");
    const icon = entry.kind === "module"
      ? (entry.icon ?? "plugins/codex-plugin/assets/icon.svg")
      : (pluginManifest.interface?.composerIcon ?? "assets/icon.svg");
    assert.equal(await exists(path.join(pluginRoot, icon)), true);
  }

  assert.equal(built.plugins.some((plugin) => plugin.id === "operations"), false, "operations folds into engineering");

  const production = built.plugins.find((plugin) => plugin.id === "visual-production");
  assert.ok(production);
  const productionRouter = await readFile(production.skillEntry, "utf8");
  assert.ok(productionRouter.includes("(../../plugins/visual-production/references/production-charter.md)"));
  assert.match(productionRouter, /separately installed `raea-visual` specialist/);
  const charterPath = "plugins/visual-production/references/production-charter.md";
  assert.equal(await exists(path.join(production.directory, charterPath)), true);
  const scientificGuidePath = "plugins/visual-production/references/scientific-presentation-guide.md";
  assert.equal(await exists(path.join(production.directory, scientificGuidePath)), true);
  const scientificContract = await readFile(path.join(production.directory, "skills/modules/scientific-presentation.md"), "utf8");
  assert.match(scientificContract, /scientific integrity/i);
  assert.match(scientificContract, /\| `poster` \|/);
  assert.equal(await exists(path.join(production.directory, "skills/raea-visual")), false, "RAEA must stay a separately installed specialist");

  const wiki = built.plugins.find((plugin) => plugin.id === "brotato-wiki");
  assert.ok(wiki);
  assert.equal(wiki.kind, "standalone");
  assert.equal(catalog.plugins.find((entry) => entry.id === wiki.id)?.parent, "writing");
  assert.equal(registry.modules.some((module) => module.id === wiki.id), false, "Brotato Wiki is not a canonical module");
  for (const file of [
    "skills/brotato-wiki/SKILL.md",
    "references/cli-workflow.md",
    "references/editing.md",
    "references/sources.md",
    "scripts/wiki.py",
    "scripts/wiki.ps1",
    "scripts/run-python.ps1",
    "scripts/wiki_lib/__init__.py",
    "scripts/wiki_lib/api_client.py",
    "scripts/wiki_lib/cli.py",
    "scripts/wiki_lib/errors.py",
    "scripts/wiki_lib/login_page.py",
    "scripts/wiki_lib/session_store.py",
    "scripts/wiki_lib/settings.py",
    "assets/brotato-wiki.png",
  ]) {
    assert.equal(await exists(path.join(wiki.directory, file)), true, "Brotato Wiki plugin must ship: " + file);
  }
  assert.equal(await exists(path.join(wiki.directory, "scripts/mcp_server.py")), false, "Brotato Wiki must not ship an MCP server");
  assert.equal(await exists(path.join(wiki.directory, ".codex-plugin/mcp.json")), false, "Brotato Wiki must not ship MCP configuration");
  const wikiSkill = await readFile(path.join(wiki.directory, "skills/brotato-wiki/SKILL.md"), "utf8");
  assert.match(wikiSkill, /Read-Only Advisor/);
  assert.match(wikiSkill, /MediaWiki/);
  assert.doesNotMatch(wikiSkill, /Pywikibot/);
  assert.match(wikiSkill, /Never edit wiki pages or invoke a write operation/i);
  assert.match(wikiSkill, /`query`,/);
  assert.match(wikiSkill, /`parse`/);
  assert.match(wikiSkill, /no MCP server/);

  const brotatoDev = built.plugins.find((plugin) => plugin.id === "brotato-mod-dev");
  assert.ok(brotatoDev);
  assert.equal(brotatoDev.kind, "standalone");
  assert.equal(catalog.plugins.find((entry) => entry.id === brotatoDev.id)?.parent, "engineering");
  assert.equal(brotatoDev.hooks, "hooks/brotato-hooks.json");
  const brotatoHooks = await readJson<{ hooks: Record<string, { hooks: { command: string }[] }[]> }>(
    path.join(brotatoDev.directory, brotatoDev.hooks),
  );
  const gameRoot = path.join(temp, "renamed game");
  const modRoot = path.join(gameRoot, "mods-unpacked", "Example-Mod", "items");
  const otherRoot = path.join(modRoot, "Brotato");
  await mkdir(otherRoot, { recursive: true });
  const gameConfig = 'config_version=4\r\n\r\n[application]\r\nconfig/name="Brotato"\r\n';
  await writeFile(path.join(gameRoot, "project.godot"), gameConfig);
  const route = (cwd: string, hook_event_name = "UserPromptSubmit") => {
    const result = spawnSync(process.execPath, [path.join(brotatoDev.directory, "scripts/project-context.ts")], {
      input: JSON.stringify({ cwd, hook_event_name, prompt: "修复道具效果" }), encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  for (const event of ["SessionStart", "UserPromptSubmit"]) {
    assert.equal(brotatoHooks.hooks[event]?.[0]?.hooks[0]?.command, 'node "${PLUGIN_ROOT}/scripts/project-context.ts"');
    const output = JSON.parse(route(event === "SessionStart" ? gameRoot : modRoot, event)).hookSpecificOutput;
    assert.equal(output.hookEventName, event);
    assert.match(output.additionalContext, /brotato-mod-dev first/);
    assert.match(output.additionalContext, /godot-3-dev/);
  }
  for (const config of [gameConfig.replace("Brotato", "Other"), gameConfig.replace("=4", "=5"), gameConfig.replace("application", "debug"), ""]) {
    await writeFile(path.join(otherRoot, "project.godot"), config);
    assert.equal(route(otherRoot), "");
  }
  assert.equal(route(gameRoot, "PreToolUse"), "");
  assert.equal(route(""), "");
  const brotatoSkill = await readFile(brotatoDev.skillEntry, "utf8");
  for (const reference of [
    "references/new-content-loader.md",
    "references/gameplay.md",
    "references/verification.md",
    "examples/README.md",
  ]) {
    assert.ok(brotatoSkill.includes("../../" + reference));
    assert.ok(await exists(path.join(brotatoDev.directory, reference)));
  }
  assert.match(brotatoSkill, /`Yoko-NewContentLoader` as a required/);
  const sampleId = "AzSkills-NclSmoke";
  const sampleRoot = path.join(brotatoDev.directory, "examples", sampleId);
  const sampleManifest = await readJson<{ name: string; namespace: string; dependencies: string[] }>(
    path.join(sampleRoot, "manifest.json"),
  );
  assert.equal(sampleManifest.namespace + "-" + sampleManifest.name, sampleId);
  assert.deepEqual(sampleManifest.dependencies, ["Yoko-NewContentLoader"]);
  assert.equal((await readFile(path.join(sampleRoot, "mod_main.gd"), "utf8")).trim(), "extends Node");
  const sampleCsv = await readFile(path.join(sampleRoot, "translations/NclSmoke.csv"), "utf8");
  const [sampleHeader, sampleRow] = sampleCsv.trim().split(/\r?\n/);
  assert.equal(sampleHeader, "keys,en,fr");
  assert.match(sampleRow ?? "", /^AZSKILLS_NCL_SMOKE_READY,[^,]+,[^,]+$/);
  const sampleRegistry = await readFile(path.join(sampleRoot, "NewContentData.tres"), "utf8");
  assert.match(sampleRegistry, /^\[gd_resource type="Resource" load_steps=4 format=2\]/);
  assert.match(sampleRegistry, /^script = ExtResource\( 1 \)$/m);
  assert.match(sampleRegistry, /^translations = \[ ExtResource\( 2 \), ExtResource\( 3 \) \]$/m);
  assert.ok(sampleRegistry.includes(`path="res://mods-unpacked/${sampleManifest.dependencies[0]}/NewContent.gd" type="Script" id=1`));
  assert.deepEqual(
    [...sampleRegistry.matchAll(/path="([^"]+)" type="Translation" id=(\d+)/g)].map((match) => [match[1], match[2]]),
    sampleHeader.split(",").slice(1).map((locale, index) => [
      `res://mods-unpacked/${sampleId}/translations/NclSmoke.${locale}.translation`, String(index + 2),
    ]),
  );
  const brotatoDevIcon = await readFile(path.join(brotatoDev.directory, "assets/brotato-mod-dev.png"));
  assert.equal(brotatoDevIcon.toString("hex", 0, 8), "89504e470d0a1a0a");
  assert.equal(brotatoDevIcon.readUInt32BE(16), 512);
  assert.equal(brotatoDevIcon.readUInt32BE(20), 512);
  assert.equal(brotatoDevIcon[25], 6, "Brotato Mod Dev icon must preserve transparency in RGBA");
  assert.ok(await exists(path.join(brotatoDev.directory, "THIRD_PARTY_NOTICES.md")));

  const academic = built.plugins.find((plugin) => plugin.id === "academic-writing");
  assert.ok(academic);
  assert.equal(academic.kind, "standalone");
  assert.equal(catalog.plugins.find((entry) => entry.id === academic.id)?.parent, "writing");
  assert.equal(registry.modules.some((module) => module.id === academic.id), false, "Academic writing is not a canonical module");
  for (const file of [
    "skills/academic-writing/SKILL.md",
    "references/argument-structure.md",
    "references/literature-positioning.md",
    "references/reference-integrity.md",
    "references/results-reporting.md",
    "references/review-and-rebuttal.md",
    "references/prose-quality.md",
    "assets/academic-writing.png",
    "assets/academic-writing.svg",
  ]) {
    assert.equal(await exists(path.join(academic.directory, file)), true, "Academic writing plugin must ship: " + file);
  }
  const academicSkill = await readFile(path.join(academic.directory, "skills/academic-writing/SKILL.md"), "utf8");
  for (const reference of [
    "argument-structure.md",
    "literature-positioning.md",
    "reference-integrity.md",
    "results-reporting.md",
    "review-and-rebuttal.md",
    "prose-quality.md",
  ]) {
    assert.ok(academicSkill.includes("references/" + reference), "Academic writing skill must link " + reference);
  }
  assert.match(academicSkill, /Never invent a citation/);
  assert.match(academicSkill, /attached to the Writing plugin/);
  const sound = built.plugins.find((plugin) => plugin.id === "sound");
  assert.ok(sound);
  assert.equal(sound.kind, "standalone");
  assert.equal(catalog.plugins.find((entry) => entry.id === sound.id)?.parent, "visual-production");
  assert.equal(registry.modules.some((module) => module.id === sound.id), false, "Sound is not a canonical module");
  for (const file of [
    "skills/sound/SKILL.md",
    "references/sfx-synthesis.md",
    "references/sfx-library.md",
    "references/voice-production.md",
    "references/audio-analysis.md",
    "assets/sound.png",
    "assets/sound.svg",
  ]) {
    assert.equal(await exists(path.join(sound.directory, file)), true, "Sound plugin must ship: " + file);
  }
  const soundSkill = await readFile(path.join(sound.directory, "skills/sound/SKILL.md"), "utf8");
  for (const reference of ["sfx-synthesis.md", "sfx-library.md", "voice-production.md", "audio-analysis.md"]) {
    assert.ok(soundSkill.includes("references/" + reference), "Sound skill must link " + reference);
  }
  assert.match(soundSkill, /attached to the\s+`visual-production` plugin/);
  assert.match(wikiSkill, /browser/i);
  assert.doesNotMatch(wikiSkill, /scripts\/wiki\.ps1 (publish|edit-entry|add-entry|edit-section|add-row|create|config)/);
  const wikiCli = await readFile(path.join(wiki.directory, "references/cli-workflow.md"), "utf8");
  assert.match(wikiCli, /wiki\.ps1/);
  assert.match(wikiCli, /It cannot edit or create a\s+wiki page/);
  assert.match(wikiCli, /MediaWiki `query`, `parse`, and `login` actions/);
  assert.match(wikiCli, /No MCP server is included/);
  assert.match(wikiCli, /https:\/\/brotato\.wiki\.spellsandguns\.com\//);
  assert.match(wikiCli, /Special:Upload/);
  assert.match(wikiCli, /Never claim a wiki change was saved/);
  assert.doesNotMatch(wikiCli, /wiki\.ps1 (publish|edit-entry|add-entry|edit-section|add-row|create|config)/);
  const wikiWrapper = await readFile(path.join(wiki.directory, "scripts/wiki.ps1"), "utf8");
  assert.match(wikiWrapper, /'login', 'logout', 'check'/);
  for (const command of ["publish", "edit-entry", "add-entry", "edit-section", "add-row", "create", "config"]) {
    assert.doesNotMatch(wikiWrapper, new RegExp("ValidateSet\\([^)]*'" + command + "'"), "Brotato Wiki wrapper must not expose " + command);
  }
  assert.doesNotMatch(wikiWrapper, /--summary|\\$Summary/);
  assert.doesNotMatch(wikiWrapper, /Read-Host/);
  assert.match(wikiWrapper, /run-python\.ps1/);
  const wikiLauncher = await readFile(path.join(wiki.directory, "scripts/run-python.ps1"), "utf8");
  assert.match(wikiLauncher, /Get-Command uv/);
  assert.match(wikiLauncher, /python find --no-project/);
  const wikiTransport = await readFile(path.join(wiki.directory, "scripts/wiki_lib/cli.py"), "utf8");
  assert.match(wikiTransport, /def cmd_check/);
  assert.match(wikiTransport, /def cmd_login/);
  assert.match(wikiTransport, /def cmd_logout/);
  assert.match(wikiTransport, /def preview_entry/);
  assert.match(wikiTransport, /def entry_source/);
  for (const symbol of ["save_text", "cmd_publish", "cmd_edit_entry", "cmd_add_entry", "cmd_edit_section", "cmd_add_row", "cmd_create", "cmd_config"]) {
    assert.doesNotMatch(wikiTransport, new RegExp("def " + symbol + "\\b"), "Brotato Wiki CLI must not define " + symbol);
  }
  assert.doesNotMatch(wikiTransport, /basetimestamp/);
  for (const command of ["publish", "edit-entry", "add-entry", "edit-section", "add-row", "create", "config"]) {
    assert.doesNotMatch(wikiTransport, new RegExp('"' + command + '":'), "Brotato Wiki CLI command table must not include " + command);
  }
  const wikiSession = await readFile(path.join(wiki.directory, "scripts/wiki_lib/session_store.py"), "utf8");
  assert.match(wikiSession, /CryptProtectData/);
  const wikiApi = await readFile(path.join(wiki.directory, "scripts/wiki_lib/api_client.py"), "utf8");
  assert.match(wikiApi, /urllib\.request/);
  assert.match(wikiApi, /READ_ONLY_ACTIONS = \{"query", "parse", "login"\}/);
  assert.match(wikiApi, /if action not in READ_ONLY_ACTIONS/);
  assert.match(wikiApi, /action=.* is blocked: this plugin is a read-only advisor/);
  const wikiLogin = await readFile(path.join(wiki.directory, "scripts/wiki_lib/login_page.py"), "utf8");
  assert.match(wikiLogin, /def open_login/);
  assert.match(wikiLogin, /127\.0\.0\.1/);
  assert.match(wikiLogin, /secrets\.token_urlsafe/);
  const wikiEntry = await readFile(path.join(wiki.directory, "scripts/wiki.py"), "utf8");
  for (const text of [wikiTransport, wikiSession, wikiApi, wikiLogin, wikiEntry]) {
    assert.doesNotMatch(text, /pywikibot/);
  }
  const wikiManifest = JSON.parse(await readFile(path.join(wiki.directory, ".codex-plugin/plugin.json"), "utf8")) as {
    mcpServers?: string;
    interface?: { capabilities?: string[] };
  };
  assert.equal(wikiManifest.mcpServers, undefined, "Brotato Wiki must not declare an MCP server");
  assert.deepEqual(wikiManifest.interface?.capabilities, ["Read"]);
  const writing = built.plugins.find((plugin) => plugin.id === "writing");
  assert.ok(writing);
  const writingRouter = await readFile(writing.skillEntry, "utf8");
  assert.match(writingRouter, /Brotato Wiki/);
  const documentContract = await readFile(path.join(writing.directory, "skills/modules/document-writing.md"), "utf8");
  assert.match(documentContract, /\[Brotato Wiki workflow\]\(brotato-wiki\.md\)/);
  for (const mode of ["wiki-write", "wiki-translate", "wiki-audit"]) {
    assert.ok(registry.modules.find((module) => module.id === "document-writing")?.modes.includes(mode));
    assert.ok(documentContract.includes(mode));
  }
  for (const file of [
    "skills/modules/brotato-wiki.md",
    "plugins/writing/references/brotato-wiki/editing.md",
    "plugins/writing/references/brotato-wiki/sources.md",
  ]) {
    assert.equal(await exists(path.join(writing.directory, file)), true, "Writing must bundle wiki content: " + file);
  }
  assert.match(documentContract, /\[Medical manuscript workflow\]\(medical-manuscript\.md\)/);
  for (const mode of ["manuscript-write", "manuscript-audit", "manuscript-revise"]) {
    assert.ok(registry.modules.find((module) => module.id === "document-writing")?.modes.includes(mode));
    assert.ok(documentContract.includes(mode));
  }
  for (const file of [
    "skills/modules/medical-manuscript.md",
    "plugins/writing/references/medical-manuscript/imrad.md",
    "plugins/writing/references/medical-manuscript/reporting-guidelines.md",
    "plugins/writing/references/medical-manuscript/peer-review.md",
    "plugins/writing/references/medical-manuscript/english-precision.md",
  ]) {
    assert.equal(await exists(path.join(writing.directory, file)), true, "Writing must bundle medical manuscript content: " + file);
  }
  assert.equal(await exists(path.join(writing.directory, "skills/brotato-wiki")), false, "Wiki must use the Writing router");
  assert.equal(await exists(path.join(writing.directory, "plugins/brotato-wiki")), false, "The standalone plugin must not be bundled");
  const raea = built.plugins.find((plugin) => plugin.id === "raea-visual");
  assert.ok(raea);
  assert.equal(raea.kind, "standalone");
  assert.equal(catalog.plugins.find((entry) => entry.id === raea.id)?.parent, "visual-production");
  assert.equal(registry.modules.some((module) => module.id === raea.id), false, "RAEA is not a canonical module");
  for (const file of [
    "assets/raea-visual.png",
    "LICENSES/Apache-2.0.txt",
    "THIRD_PARTY_NOTICES.md",
    "references/raea/craft/NOTICE",
    "references/raea/reference/cli.md",
    "references/raea/reference/sdk.md",
    "references/raea/reference/files.md",
    "references/raea/craft/floor.md",
    "references/raea/craft/ROUTER.md",
    "references/raea/craft/rubric.md",
    "references/raea/motion.md",
    "references/raea/components.md",
  ]) {
    assert.equal(await exists(path.join(raea.directory, file)), true, "RAEA support file must ship: " + file);
  }
  const raeaSkill = await readFile(raea.skillEntry, "utf8");
  assert.ok(raeaSkill.includes("(../../references/raea/reference/cli.md)"));
  assert.match(raeaSkill, /loading the installed\s+`visual-production` skill/);

  const engineering = built.plugins.find((plugin) => plugin.id === "engineering");
  assert.ok(engineering);
  const cleanupContracts = [
    "plugins/engineering/references/workflow.md",
    "plugins/codex-plugin/taste/references/temporary-files.md",
    "plugins/codex-plugin/taste/prompts/user-steer.md",
    "plugins/codex-plugin/taste/recipe/main.md",
    "plugins/codex-plugin/taste/recipe/independent.md",
    "plugins/codex-plugin/taste/recipe/sub.md",
    "skills/modules/taste.md",
  ];
  for (const contractPath of cleanupContracts) {
    const contract = await readFile(path.join(root, contractPath), "utf8");
    const packaged: string = await readFile(path.join(engineering.directory, contractPath), "utf8");
    assert.equal(packaged, contract, "packaged cleanup contract must match source: " + contractPath);
    const normalized = contract.replace(/\s+/g, " ");
    assert.match(normalized, /one-off .*?(?:validation|verification) scripts?/i, "delivery guidance must classify one-off verification scripts as disposable: " + contractPath);
    assert.match(normalized, /`clean`.*?(?:success|successful)/i, "delivery guidance must require successful manifest cleanup: " + contractPath);
    assert.match(normalized, /unregistered disposable/i, "delivery guidance must audit artifacts outside the manifest: " + contractPath);
    assert.match(normalized, /including ignored paths/i, "delivery audit must include ignored artifacts: " + contractPath);
    assert.match(normalized, /blocks? (?:delivery|commit)|do not commit/i, "unresolved cleanup must block delivery: " + contractPath);
    assert.match(normalized, /commit.*?pull request.*?merge/i, "cleanup gate must cover each delivery boundary: " + contractPath);
    const cleanupParagraphs = contract.split(/\r?\n\s*\r?\n/).filter((paragraph) => /manifest|disposable/i.test(paragraph)).join(" ");
    assert.doesNotMatch(cleanupParagraphs, /(?:must not|without)[^.]*block(?:ing)? completion/i, "hook warnings must not waive delivery cleanup: " + contractPath);
  }
  assert.equal(await exists(path.join(engineering.directory, "plugins/codex-plugin/hooks/engineering-hooks.json")), true);
  assert.equal(await exists(path.join(engineering.directory, "plugins/codex-plugin/taste/hooks/steer.ts")), true);
  assert.equal(await exists(path.join(engineering.directory, "plugins/codex-plugin/taste/hooks/local-tools.ts")), true);
  assert.equal(await exists(path.join(engineering.directory, "plugins/codex-plugin/taste/hooks/temp-manifest.ts")), true);
  assert.equal(await exists(path.join(engineering.directory, "plugins/codex-plugin/taste/hooks/temporary-files.ts")), true);
  assert.equal(await exists(path.join(engineering.directory, "plugins/codex-plugin/taste/hooks/branch-cleanup.ts")), true);
  assert.equal(await exists(path.join(engineering.directory, "plugins/codex-plugin/taste/references/temporary-files.md")), true);
  assert.equal(await exists(path.join(engineering.directory, "plugins/codex-plugin/taste/prompts/user-steer.md")), true);
  assert.equal(await exists(path.join(engineering.directory, "plugins/codex-plugin/taste/recipe/main.md")), true);
  assert.equal(await exists(path.join(engineering.directory, "src/runtime.ts")), true);
  for (const policyFile of ["plugins/codex-plugin/hooks/github-policy.ts", "plugins/codex-plugin/hooks/publication-git-hook.ts", "plugins/codex-plugin/taste/hooks/branch-cleanup.ts", "src/guards/github-remote.ts", "src/guards/attribution.ts", "tools/git-hooks/commit-msg", "tools/git-hooks/pre-push"]) {
    assert.equal(await readFile(path.join(engineering.directory, policyFile), "utf8"), await readFile(path.join(root, policyFile), "utf8"));
  }
  // Godot support is its own plugin, so engineering must stop shipping it.
  assert.equal(await exists(path.join(engineering.directory, "plugins/codex-plugin/hooks/godot3-guard.ts")), false, "Godot guard must move to godot-dev");
  assert.equal(await exists(path.join(engineering.directory, "godot-3-dev/scripts/check-godot-3x.ts")), false, "Godot checker must move to godot-dev");
  assert.equal(await exists(path.join(engineering.directory, "godot-3-dev/references/api-3.6.json")), false, "Godot API snapshot must move to godot-dev");

  const engineeringHooks = JSON.parse(
    await readFile(path.join(engineering.directory, "plugins/codex-plugin/hooks/engineering-hooks.json"), "utf8"),
  ) as { hooks: Record<string, Array<{ matcher?: string; hooks: Array<{ command: string }> }>> };
  const dispatcher = await readFile(path.join(engineering.directory, "plugins/codex-plugin/hooks/dispatch.ts"), "utf8");
  for (const event of ["SessionStart", "UserPromptSubmit", "SubagentStart"]) {
    assert.ok(engineeringHooks.hooks[event]?.some((group) => group.hooks.some((hook) => hook.command.includes("hooks/dispatch.ts"))), "engineering must register the dispatcher for " + event);
    assert.match(dispatcher, new RegExp('event === "' + event + '"[\\s\\S]*?steerStep\\('), "dispatcher must route " + event + " to the taste steer");
  }
  assert.equal(JSON.stringify(engineeringHooks).includes("godot3-guard.ts"), false, "engineering hooks must not mention godot3-guard.ts");
  for (const event of ["SessionStart", "UserPromptSubmit", "SubagentStart", "PreToolUse", "Stop"]) {
    assert.ok(engineeringHooks.hooks[event]?.some((group) => group.hooks.some((hook) => hook.command.includes("hooks/dispatch.ts"))), "engineering must register the dispatcher for " + event);
    assert.match(dispatcher, new RegExp('event === "' + event + '"[\\s\\S]*?temporaryFilesStep\\('), "dispatcher must route " + event + " to the temporary-file hook");
  }
  assert.ok(engineeringHooks.hooks.PostToolUse?.some((group) => group.matcher?.includes("wait_agent") && group.hooks.some((hook) => hook.command.includes("hooks/dispatch.ts"))), "engineering must keep the taste agent-result steer through the dispatcher");
  assert.match(dispatcher, /event === "PostToolUse"[\s\S]*?steerStep\(/, "dispatcher must route PostToolUse to the taste steer");

  const godot = built.plugins.find((plugin) => plugin.id === "godot-dev");
  assert.ok(godot);
  assert.equal(await exists(path.join(godot.directory, "scripts/check-godot-3x.ts")), true);
  assert.equal(await exists(path.join(godot.directory, "scripts/check-godot-4x.ts")), true);
  assert.equal(await exists(path.join(godot.directory, "scripts/godot3-lexical.ts")), true);
  assert.equal(await exists(path.join(godot.directory, "references/godot-3x/api-3.6.json")), true);
  assert.equal(await exists(path.join(godot.directory, "references/godot-4x/api-4.8.json")), true);
  assert.equal(await exists(path.join(godot.directory, "skills/godot-3-dev/SKILL.md")), true);
  assert.equal(await exists(path.join(godot.directory, "skills/godot-4-dev/SKILL.md")), true);
  assert.equal(await exists(path.join(godot.directory, "hooks/godot-hooks.json")), true, "godot-dev must ship the direct-runtime guard hook");
  assert.equal(await exists(path.join(godot.directory, "scripts/engine-discovery.ts")), true, "godot-dev must package the engine discovery hook");
  assert.equal(await exists(path.join(godot.directory, "scripts/runtime-guard.ts")), true, "godot-dev must package the runtime guard");
  assert.equal(await exists(path.join(godot.directory, "scripts/project-runtime.ts")), true, "godot-dev must package the version-locked runner");
  const godotHooks = JSON.parse(await readFile(path.join(godot.directory, "hooks/godot-hooks.json"), "utf8")) as {
    hooks: Record<string, Array<{ hooks: Array<{ command: string }> }>>;
  };
  assert.deepEqual(Object.keys(godotHooks.hooks), ["SessionStart", "UserPromptSubmit", "PreToolUse"]);
  for (const event of ["SessionStart", "UserPromptSubmit"]) {
    assert.ok(godotHooks.hooks[event]?.[0]?.hooks[0]?.command.includes("engine-discovery.ts"), "godot-dev must discover configured engines on " + event);
  }
  assert.ok(godotHooks.hooks.PreToolUse?.[0]?.hooks[0]?.command.includes("runtime-guard.ts"), "godot-dev must keep the runtime guard on PreToolUse");

  const autoHotkey = built.plugins.find((plugin) => plugin.id === "autohotkey-dev");
  assert.ok(autoHotkey);
  assert.equal(await exists(path.join(autoHotkey.directory, "skills/autohotkey-dev/SKILL.md")), true);
  assert.equal(await exists(path.join(autoHotkey.directory, "references/autohotkey-v1.md")), true, "autohotkey-dev must ship the v1 reference");
  assert.equal(await exists(path.join(autoHotkey.directory, "references/autohotkey-v2.md")), true, "autohotkey-dev must ship the v2 reference");
  assert.equal(await exists(path.join(autoHotkey.directory, "references/runtime.md")), true, "autohotkey-dev must document executable configuration");
  assert.equal(await exists(path.join(autoHotkey.directory, "assets/autohotkey-dev.png")), true, "autohotkey-dev must ship its Dev-badged icon");
  assert.equal(await exists(path.join(autoHotkey.directory, "assets/autohotkey-dev.svg")), true, "autohotkey-dev must ship the editable icon source");
  assert.equal(await exists(path.join(autoHotkey.directory, "hooks/autohotkey-hooks.json")), true, "autohotkey-dev must ship the direct-runtime guard hook");
  assert.equal(await exists(path.join(autoHotkey.directory, "scripts/settings.ts")), true, "autohotkey-dev must package the executable settings reader");
  assert.equal(await exists(path.join(autoHotkey.directory, "scripts/engine-discovery.ts")), true, "autohotkey-dev must package the engine discovery hook");
  assert.equal(await exists(path.join(autoHotkey.directory, "scripts/runtime-guard.ts")), true, "autohotkey-dev must package the runtime guard");
  assert.equal(await exists(path.join(autoHotkey.directory, "scripts/run-script.ts")), true, "autohotkey-dev must package the configured-executable runner");
  assert.equal(await exists(path.join(autoHotkey.directory, "scripts/mcp-server.ts")), true, "autohotkey-dev must package its documentation MCP server");
  assert.equal(await exists(path.join(autoHotkey.directory, ".codex-plugin/mcp.json")), true, "autohotkey-dev must register its MCP server");
  const autoHotkeyHooks = JSON.parse(await readFile(path.join(autoHotkey.directory, "hooks/autohotkey-hooks.json"), "utf8")) as {
    hooks: Record<string, Array<{ hooks: Array<{ command: string }> }>>;
  };
  assert.deepEqual(Object.keys(autoHotkeyHooks.hooks), ["SessionStart", "UserPromptSubmit", "PreToolUse"]);
  for (const event of ["SessionStart", "UserPromptSubmit"]) {
    assert.ok(autoHotkeyHooks.hooks[event]?.[0]?.hooks[0]?.command.includes("engine-discovery.ts"), "autohotkey-dev must discover configured engines on " + event);
  }
  assert.ok(autoHotkeyHooks.hooks.PreToolUse?.[0]?.hooks[0]?.command.includes("runtime-guard.ts"), "autohotkey-dev must keep the runtime guard on PreToolUse");

  const scriptCat = built.plugins.find((plugin) => plugin.id === "scriptcat-mod-dev");
  assert.ok(scriptCat);
  for (const skill of ["scriptcat-userscript"]) {
    assert.equal(await exists(path.join(scriptCat.directory, "skills", skill, "SKILL.md")), true, "scriptcat-mod-dev must ship skill " + skill);
  }
  assert.equal(await exists(path.join(scriptCat.directory, "codex-plugin/hooks/scriptcat-intent.ts")), false, "the ScriptCat routing hook is retired");
  assert.equal(await exists(path.join(scriptCat.directory, "codex-plugin/hooks/scriptcat-guard.ts")), false, "the retired ScriptCat guard must not ship");
  assert.equal(await exists(path.join(scriptCat.directory, ".codex-plugin/mcp.json")), false, "the retired sctl MCP manifest must not ship");
  assert.equal(await exists(path.join(built.marketplace, "plugins/sctl")), false, "the retired sctl plugin must not ship");

  const raeaPlugin = built.plugins.find((plugin) => plugin.id === "raea-visual");
  assert.ok(raeaPlugin);
  assert.equal(await exists(path.join(raeaPlugin.directory, ".codex-plugin/mcp.json")), false, "raea-visual drives the CLI directly and must not ship the retired MCP server");
  assert.equal(await exists(path.join(raeaPlugin.directory, "mcp/raea-server.ts")), false, "the retired RAEA MCP server must not ship");
  assert.equal(await exists(path.join(raeaPlugin.directory, "skills/raea-visual/SKILL.md")), true);
  const raeaManifest = JSON.parse(await readFile(path.join(raeaPlugin.directory, ".codex-plugin/plugin.json"), "utf8")) as { hooks?: string };
  assert.equal(raeaManifest.hooks, "./hooks/raea-hooks.json");
  const raeaHooks = JSON.parse(await readFile(path.join(raeaPlugin.directory, "hooks/raea-hooks.json"), "utf8")) as {
    hooks: Record<string, Array<{ hooks: Array<{ command: string; timeout: number }> }>>;
  };
  assert.deepEqual(Object.keys(raeaHooks.hooks), ["SessionStart", "UserPromptSubmit", "Stop"]);
  for (const event of Object.keys(raeaHooks.hooks)) {
    const [group] = raeaHooks.hooks[event] ?? [];
    const [hook] = group?.hooks ?? [];
    assert.equal(hook?.command, "raea hook codex", event + " must delegate to the installed RAEA CLI");
    assert.ok((hook?.timeout ?? 0) > 0, event + " must have a finite timeout");
  }
  assert.equal(catalog.plugins.find((entry) => entry.id === "raea-visual")?.hooks, "hooks/raea-hooks.json");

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
  assert.ok(skillText.includes("(skills/modules/ui-design.md)"));
  assert.equal(await exists(path.join(skillView, ".codex-plugin")), false);
  assert.equal(await exists(path.join(skillView, "skills/modules/ui-design.md")), true);
  assert.equal(await exists(path.join(skillView, "skills", "SKILL-SYSTEM.md")), true);

  const productionSkillView = path.join(temp, "production-skill-view");
  await buildPlugin(root, "visual-production", productionSkillView, "skill");
  const productionSkillText = await readFile(path.join(productionSkillView, "SKILL.md"), "utf8");
  assert.ok(productionSkillText.includes("(" + charterPath + ")"), "Skill-view charter link must resolve from the skill root");
  assert.equal(await exists(path.join(productionSkillView, charterPath)), true);
  assert.match(productionSkillText, /separately installed `raea-visual` specialist/);

  // Standalone plugins are copied as authored, so a throwaway fixture
  // repository keeps that branch covered next to the module build.
  const fixtureRoot = path.join(temp, "fixture-repo");
  const fixturePlugin = path.join(fixtureRoot, "plugins/hook-fixture");
  await mkdir(path.join(fixturePlugin, ".codex-plugin"), { recursive: true });
  await mkdir(path.join(fixtureRoot, "tools/catalog"), { recursive: true });
  await writeFile(
    path.join(fixtureRoot, "tools/catalog/plugins.json"),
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

  const publishRoot = path.join(temp, "publish");
  await mkdir(path.join(publishRoot, "tools/catalog"), { recursive: true });
  await writeFile(path.join(publishRoot, "tools/catalog/plugins.json"), JSON.stringify(catalog));
  await mkdir(path.join(publishRoot, "dist/azskills-marketplace"), { recursive: true });
  const repositoryManifest = await publishRepositoryMarketplace(publishRoot, path.join(publishRoot, "dist/azskills-marketplace"));
  assert.equal(repositoryManifest, path.join(publishRoot, ".agents/plugins/marketplace.json"));
  const committedManifest = JSON.parse(await readFile(repositoryManifest, "utf8")) as Record<string, unknown>;
  const committedExpected = marketplaceManifest(catalog, "dist/azskills-marketplace");
  assert.deepEqual(committedManifest, committedExpected);
  await assert.rejects(publishRepositoryMarketplace(root, temp), /inside the repository/);

  const engineeringHook = path.join(built.marketplace, "plugins/engineering/plugins/codex-plugin/taste/hooks/temporary-files.ts");
  const hookRoot = path.join(temp, "engineering-artifacts");
  await mkdir(hookRoot);
  for (const event of ["SessionStart", "Stop"]) {
    const hookResult = spawnSync(process.execPath, [engineeringHook], {
      cwd: hookRoot,
      env: { ...process.env, PLUGIN_DATA: path.join(temp, "engineering-data") },
      input: JSON.stringify({ hook_event_name: event, session_id: "packaged-engineering", cwd: hookRoot }),
      encoding: "utf8",
    });
    assert.equal(hookResult.status, 0, hookResult.stderr);
    assert.equal(JSON.parse(hookResult.stdout).continue, true, hookResult.stdout);
  }
  assert.deepEqual(await readdir(hookRoot), []);

  console.log("Plugin packaging tests passed: " + built.plugins.length + " self-contained plugins, marketplace entries, hook assets, skill views, deterministic archives, repository manifest, and no routing hook.");
} finally {
  await rm(temp, { recursive: true, force: true });
}

await import('./test-temp-manifest.ts');
