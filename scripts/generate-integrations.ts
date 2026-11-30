import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorCode, readJson } from './runtime.ts';
import type { IntegrationMechanism, IntegrationRegistry, IntegrationTool, PluginCatalog } from './types.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const registryPath = path.join(root, 'integrations/tools.json');
const registry = await readJson<IntegrationRegistry>(registryPath);
const catalog = await readJson<PluginCatalog>(path.join(root, 'catalog/plugins.json'));
const check = process.argv.includes('--check');
const workflowIds = catalog.plugins.filter((entry) => entry.kind === 'module').map((entry) => entry.id);
const standaloneIds = catalog.plugins.filter((entry) => entry.kind === 'standalone').map((entry) => entry.id);
const pluginCount = catalog.plugins.length;

const labels: Record<IntegrationMechanism, string> = {
  'native-skills': 'Native skill folders',
  'shared-skills': 'Shared skill folders',
  'codex-plugin': 'Codex plugin marketplace',
  'claude-plugin': 'Claude plugin marketplace',
  manual: 'Manual import',
  mcp: 'MCP server',
};

// Pi has native skill folders and a package channel, so the shared-folder
// label would understate what the guide actually delivers.
const connectionLabel = (tool: IntegrationTool): string =>
  tool.id === 'pi' ? 'Pi native skills and Pi packages' : labels[tool.mechanism];

const wizard = (scope: string): string[] => [
  'For an interactive setup, run the guided wizard from the AzSkills checkout:',
  '',
  '    node scripts/install-skills.ts',
  '',
  'The wizard asks for a client ID and defaults to ' + scope + '. Pass --mode project for project scope.',
];

const guide = (tool: IntegrationTool): string => {
  const lines: string[] = [];
  lines.push('# ' + tool.name);
  lines.push('');
  lines.push('[Back to integrations](../README.md)');
  lines.push('');
  lines.push('| Field | Value |');
  lines.push('| :--- | :--- |');
  lines.push('| Connection | ' + connectionLabel(tool) + ' |');
  lines.push('| Project target | ' + tool.target + ' |');
  lines.push('| User target | ' + tool.userTarget + ' |');
  lines.push('| Automation | ' + tool.automation + ' |');
  lines.push('| Detection | ' + tool.detection + ' |');
  lines.push('| Verification stages | ' + tool.verification.join(' → ') + ' |');
  lines.push('| Source | ' + tool.source + ' |');
  lines.push('');
  lines.push('## Install');
  lines.push('');
  if (tool.mechanism === 'codex-plugin') {
    lines.push('Build the catalog marketplace from the AzSkills checkout, then add it to Codex:');
    lines.push('');
    lines.push('    node scripts/package-plugin.ts --output /path/to/fresh/exports');
    lines.push('    codex plugin marketplace add /path/to/fresh/exports/azskills-marketplace');
    lines.push('');
    lines.push('The repository root publishes the built catalog, so the Git source can be added directly without building first:');
    lines.push('');
    lines.push('    codex plugin marketplace add https://github.com/CYoJkoY/AzSkills.git');
    lines.push('');
    lines.push('AzSkills is a catalog, not one plugin. The marketplace lists ' + pluginCount + ' independent plugins, each with its own `.codex-plugin/plugin.json`, skill entry, and reference closure:');
    lines.push('');
    lines.push('- Workflow plugins: ' + workflowIds.join(', ') + '.');
    if (standaloneIds.length > 0) {
    lines.push('- Standalone plugins: ' + standaloneIds.join(', ') + '. These bundle an upstream MCP server or CLI, so they install only through the marketplace.');
    }
    lines.push('- `delivery-loop` also carries a dead-loop restart hook, a goal-run continuation hook, and a short-lived review window that admits reviewer sub-agents so an independent model scores the work instead of the session scoring itself.');
    lines.push('');
  lines.push('Install the plugins the project needs. Each plugin is matched on its own description, so a capability no longer depends on one shared dispatcher entry. Hooks ship with `engineering` (GPT with Taste steering on session start, request, and subagents), `godot-3-dev` (the standalone Godot 3.x write guard and verifier), `delivery-loop` (delivery-state guard that admits reviewer sub-agents only inside an open review window, dead-loop restart, and goal continuation), `scriptcat-mod-dev` (two `UserPromptSubmit` pointers, one to its `sctl` skill and one to its `scriptcat-userscript` skill, plus a `PreToolUse` guard that blocks unsafe daemon, destructive, and un-targeted commands), `serena` (a `UserPromptSubmit` pointer to its own skill when a code-intelligence prompt matches, including short Chinese prompts), and `design`/`visual-assets`/`visual-production` (a `UserPromptSubmit` pointer to their router skill when an English or Chinese prompt looks visual); review and trust them when prompted. Hooks require Node.js 22.18 or newer on PATH (23.6+ on Node 23) and support installation paths containing spaces.');
    lines.push('');
  lines.push('When upgrading from an earlier release, refresh the Git snapshot with `codex plugin marketplace upgrade azskills`, then confirm each installed plugin reports its own catalog version from `catalog/plugins.json` (' + catalog.plugins.map((entry) => entry.id + '@' + entry.version).join(', ') + '). If a cached installation keeps an older version of one plugin while others move, bump that plugin with `node scripts/bump-plugin.ts <plugin-id> <major|minor|patch|x.y.z>` to rebuild it alone, or reinstall the selected plugins after a cross-cutting refresh; changing the checkout alone does not replace a cached installation. Hook trust is keyed to the handler hash, so an upgrade that changes a hook manifest or a bundled script marks those hooks for review again. Open the hook list (or `/hooks` in the CLI) to review and trust the handlers, then start a new session.');
  } else if (tool.mechanism === 'claude-plugin') {
    lines.push('The repository root publishes a Claude Code plugin marketplace, so the Git source installs without a local build:');
    lines.push('');
    lines.push('    claude plugin marketplace add https://github.com/CYoJkoY/AzSkills.git');
    lines.push('');
    lines.push('Install the plugins the project needs from the `azskills` marketplace:');
    lines.push('');
    lines.push('    /plugin install engineering@azskills');
    lines.push('');
    lines.push('AzSkills is a catalog, not one plugin. The marketplace lists ' + pluginCount + ' independent plugins, and each packaged plugin carries both a Codex manifest (`.codex-plugin/plugin.json`) and a Claude Code manifest (`.claude-plugin/plugin.json`) over the same `skills/`, `hooks/hooks.json`, and `.mcp.json` components:');
    lines.push('');
    lines.push('- Workflow plugins: ' + workflowIds.join(', ') + '.');
    if (standaloneIds.length > 0) {
    lines.push('- Standalone plugins: ' + standaloneIds.join(', ') + '. These bundle an upstream MCP server or CLI, so they install only through the marketplace.');
    }
    lines.push('');
    lines.push('To build the marketplace locally instead, run `node scripts/package-plugin.ts --refresh` and add `dist/azskills-marketplace` as a directory source. Validate a checkout with `claude plugin validate`. Hooks need Node.js 22.18 or newer on PATH (23.6+ on Node 23), and every handler reads the host variables it is given (`CLAUDE_PLUGIN_ROOT` and `CLAUDE_PLUGIN_DATA` on this host), so the same files run unchanged.');
    lines.push('');
  } else if (tool.id === 'pi') {
    lines.push('Install the workflow plugins as Pi-native skills. The project target is `.pi/skills` and the user target is `~/.pi/agent/skills`, the project and personal skill directories Pi documents:');
    lines.push('');
    lines.push('    node scripts/install-skills.ts --tool pi --mode project --project /path/to/project --plugin engineering,design');
    lines.push('    node scripts/install-skills.ts --tool pi --mode user --plugin engineering');
    lines.push('');
    lines.push('Each selected module plugin becomes its own `<skills-root>/<id>/SKILL.md` with its own reference closure, so Pi advertises each plugin by its own name and description. Pi discovers directories containing `SKILL.md` recursively, so this layout needs no Pi settings entry.');
    lines.push('');
    lines.push('Pi loads project `.pi/skills` only after project trust. On startup it either prompts, or follows a saved decision in `~/.pi/agent/trust.json`, or follows `defaultProjectTrust`. Print, JSON, and RPC runs cannot show the prompt, and under the default `ask` they skip protected project resources, so pass `--approve` for an automated run. This installer writes files only: it never creates, edits, or copies `trust.json`, `settings.json`, or `auth.json`, and it never grants trust for you.');
    lines.push('');
    lines.push('The previous shared-directory target keeps working: `--target /path/to/project/.agents/skills` still installs into the Agent Skills location Pi also reads. Nothing is moved or deleted on upgrade, so install into the native directory and remove the old copy with `--uninstall --target` when you are ready. `--dry-run`, `--yes`, `--verify`, `--rollback`, and `--uninstall` keep the same schema 4 manifest, sibling backups, and rollback snapshot as every other skill folder.');
    lines.push('');
    lines.push('To deliver skills and prompt templates as one Pi package instead, build it and install it. Without `-l`, Pi records the declaration in `~/.pi/agent/settings.json`; `-l` writes `.pi/settings.json`, which Pi reads only after project trust:');
    lines.push('');
    lines.push('    node scripts/package-pi.ts');
    lines.push('    pi install ./dist/azskills-pi');
    lines.push('    pi install -l ./dist/azskills-pi');
    lines.push('');
    lines.push('Pi has no plugin marketplace and no per-field equivalent of the Codex hooks, so this channel delivers skills and prompt templates only:');
    lines.push('');
    lines.push('- Extension: Pi loads `.ts` extensions with the full permissions of the Pi process and they can override built-in tools, so this repository ships none and registers nothing automatically. Review any extension source before installing it.');
    lines.push('- Hooks: the PowerShell 7 guard, the ScriptCat guard, the Godot write guard, the visual and Serena intent pointers, and the delivery-loop state guard, dead-loop restart, and goal continuation have no Pi equivalent. In Pi, name the skill or use `/skill:<id>` instead of relying on a prompt pointer, and keep loop-guarded work in Codex or Claude Code.');
    lines.push('- MCP: `serena` and `scriptcat-mod-dev` bundle MCP servers. Add them by hand with `pi mcp add`; the package does not configure MCP or write any MCP file.');
    lines.push('');
    lines.push('That leaves the four standalone plugins unsupported on Pi: they ship hooks or MCP servers that a skills root or skills-only package cannot carry.');
  } else if (tool.mechanism === 'native-skills' || tool.mechanism === 'shared-skills') {
    lines.push(...wizard('user scope'));
    lines.push('');
    lines.push('Install a subset of the catalog into a project skill directory:');
    lines.push('');
    lines.push('    node scripts/install-skills.ts --tool ' + tool.id + ' --mode project --project /path/to/project --plugin engineering,design');
    lines.push('');
    lines.push('Install every workflow plugin instead:');
    lines.push('');
    lines.push('    node scripts/install-skills.ts --tool ' + tool.id + ' --mode project --project /path/to/project --all-plugins');
    lines.push('');
    lines.push('Install for the current user instead:');
    lines.push('');
    lines.push('    node scripts/install-skills.ts --tool ' + tool.id + ' --mode user --plugin engineering');
    lines.push('');
    lines.push('Each selected plugin becomes its own `<skills-root>/<id>/SKILL.md` with its own reference closure, so clients discover them independently. Use --target to choose another skills root, --dry-run to inspect without writing, --rollback to restore the previous run, and --uninstall to remove only manifest-managed plugin directories. Non-interactive writes require --yes after reviewing the preview. A skills root carries no hooks, so install `delivery-loop` through the Codex plugin marketplace when you want its delivery guard, dead-loop restart, and goal continuation.');
  } else if (tool.mechanism === 'mcp') {
    lines.push(...wizard('user scope'));
    lines.push('');
    lines.push('Run the dependency-free server from the AzSkills checkout:');
    lines.push('');
    lines.push('    node scripts/azskills-mcp.ts');
    lines.push('');
    lines.push('Register it as a stdio MCP server named azskills. Example configuration:');
    lines.push('');
    lines.push('    {');
    lines.push('      "mcpServers": {');
    lines.push('        "azskills": {');
    lines.push('          "command": "node",');
    lines.push('          "args": ["<AzSkills>/scripts/azskills-mcp.ts"]');
    lines.push('        }');
    lines.push('      }');
    lines.push('    }');
    lines.push('');
    lines.push(tool.id === 'claude-desktop' ? 'Open the Claude Desktop configuration for MCP servers, paste the entry, and restart the app.' : 'Use the client MCP settings to add the entry, then refresh its tool list.');
  } else {
    lines.push(...wizard('user scope'));
    lines.push('');
    lines.push('This client has no verified filesystem skill folder in the repository registry. Export the plugin archives and import the ones you need:');
    lines.push('');
    lines.push('    node scripts/package-plugin.ts --output /path/to/fresh/exports');
    lines.push('');
    lines.push('1. Open the client project or workspace settings.');
    lines.push('2. Import the archives from /path/to/fresh/exports/zips using ' + tool.target + ' as the client import destination; retain all supporting files.');
    lines.push('3. Keep the imported copies read-only and re-import after updating AzSkills.');
  }
  lines.push('');
  lines.push('## Use');
  lines.push('');
  if (tool.mechanism === 'codex-plugin') {
    lines.push('Start a new Codex session and make a request covered by an installed plugin without naming it. The matching plugin is selected by its own description; no shared routing hook is involved.');
  } else if (tool.mechanism === 'claude-plugin') {
    lines.push('Start a new session and make a request covered by an installed plugin without naming it, for example: review this architecture. Each installed plugin is its own entry, and its skills, hooks, and bundled MCP servers load from the plugin directory.');
  } else if (tool.id === 'pi') {
    lines.push('Start Pi in the project, grant project trust once, and make a request covered by an installed skill without naming it: Pi matches on each skill description. Force a skill with `/skill:<id>` when the model does not pick it up, and run a bundled prompt with `/<id>` after the Pi package install. Alias ids such as frontend-architecture stay prompt and issue vocabulary and never install a second entry; when two skills share a name Pi keeps the first one discovered, so install each plugin once per skills root.');
  } else if (tool.mechanism === 'mcp') {
    lines.push('After the client connects, call the azskills tool with action catalog to list plugins, action plugin with id to read one plugin entry, or action module and action file to read a contract and its support files. Resources: azskills://catalog and azskills://plugins/<id>[/<path>].');
  } else {
    lines.push('Start a session and make a request covered by an installed plugin, for example: review this architecture. Each installed plugin is its own entry; member contracts and aliases such as frontend-architecture remain prompt and issue vocabulary for the owning plugin.');
  }
  lines.push('');
  lines.push('## Verify');
  lines.push('');
  lines.push(tool.verify);
  lines.push('');
  if (tool.mechanism === 'manual' || tool.mechanism === 'mcp') {
    lines.push('Confirm each imported entry reads its own contract and that catalog/plugins.json lists every plugin you installed.');
  }
  lines.push('');
  lines.push('## Remove');
  lines.push('');
  if (tool.mechanism === 'codex-plugin') {
    lines.push('Uninstall the plugins you no longer need in Codex, then remove the marketplace with `codex plugin marketplace remove azskills` when it is no longer used.');
  } else if (tool.mechanism === 'claude-plugin') {
    lines.push('Uninstall the plugins you no longer need with `/plugin uninstall <id>@azskills`, then remove the marketplace with `claude plugin marketplace remove azskills` when it is no longer used.');
  } else if (tool.id === 'pi') {
    lines.push('Remove the skill copy with the manifest-based uninstaller so files AzSkills does not own are preserved, and drop any package declaration with `pi remove`:');
    lines.push('');
    lines.push('    node scripts/install-skills.ts --uninstall --target /path/to/project/.pi/skills');
    lines.push('    pi remove ./dist/azskills-pi');
  } else if (tool.mechanism === 'native-skills' || tool.mechanism === 'shared-skills') {
    lines.push('Use the manifest-based uninstaller so files not owned by AzSkills are preserved:');
    lines.push('');
    lines.push('    node scripts/install-skills.ts --uninstall --target /path/to/project/' + tool.target);
  } else if (tool.mechanism === 'mcp') {
    lines.push('Remove the azskills MCP server entry from the client settings and restart the client.');
  } else {
    lines.push('Detach or delete the imported instruction copies in the client. No repository files are modified.');
  }
  lines.push('');
  return lines.join('\n');
};

const index = () => {
  const rows = registry.tools.map((tool) => '| [' + tool.name + '](guides/' + tool.id + '.md) | ' + connectionLabel(tool) + ' | ' + tool.target + ' |');
  return [
    '# Tool integrations',
    '',
    'AzSkills connects to AI tools through native skills, Codex and Claude plugins, MCP servers, and manual import.',
    'AzSkills is a catalog of ' + pluginCount + ' independent plugins. Skill folders install the workflow plugins individually, the Codex and Claude marketplaces install every plugin with its hooks and bundled MCP servers, and the MCP server exposes the catalog to clients without a skill folder.',
    'Manual import is used only where the vendor workflow is UI-based or not publicly documented for local files.',
    '',
    '| Tool | Mechanism | Default target |',
    '| :--- | :--- | :--- |',
    ...rows,
    '',
    '## Installer',
    '',
    'Start the interactive setup and maintenance wizard:',
    '',
    '    node scripts/install-skills.ts',
    '',
    'Or select a client, scope, and plugins explicitly:',
    '',
    '    node scripts/install-skills.ts --list',
    '    node scripts/install-skills.ts --tool codex --mode project --project /path/to/project --plugin engineering,design --dry-run',
    '    node scripts/install-skills.ts --tool codex --mode project --project /path/to/project --plugin engineering,design --yes',
    '    node scripts/install-skills.ts --tool codex --mode project --project /path/to/project --all-plugins --yes',
    '    node scripts/package-plugin.ts --output /path/to/fresh/exports',
    '    node scripts/install-skills.ts --rollback --target /path/to/project/.agents/skills --yes',
    '    node scripts/install-skills.ts --uninstall --target /path/to/project/.agents/skills --yes',
    '',
    'See [tool installers](../scripts/install-skills.ts), the [plugin packager](../scripts/package-plugin.ts), and the [MCP server](../scripts/azskills-mcp.ts).',
    '',
  ].join('\n');
};

const files = new Map<string, string>();
files.set(path.join(root, 'integrations/README.md'), index());
for (const tool of registry.tools) files.set(path.join(root, 'integrations/guides', tool.id + '.md'), guide(tool));

await mkdir(path.join(root, 'integrations/guides'), { recursive: true });
let stale = false;
for (const [file, content] of files) {
  let current = null;
  try { current = await readFile(file, 'utf8'); } catch (error) { if (errorCode(error) !== 'ENOENT') throw error; }
  if (current === null || current.replace(/\r\n/g, '\n') !== content) {
    stale = true;
    if (!check) await writeFile(file, content, 'utf8');
  }
}
if (check && stale) throw new Error('Generated integration guides are stale. Run node scripts/generate-integrations.ts');
console.log(check ? 'Integration guides are current.' : 'Generated ' + files.size + ' integration files.');
