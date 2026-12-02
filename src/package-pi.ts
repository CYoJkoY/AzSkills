/*
 * Builds the AzSkills Pi package: one skill per workflow plugin, one prompt
 * template per plugin, and the per-plugin Pi extensions.
 *
 * A Pi package is an ordinary directory. This one uses the conventional
 * `skills/`, `prompts/` and `extensions/` directories, so Pi discovers all
 * three without a settings entry.
 *
 * The packaged extensions are the files in `src/pi-extensions/`, which adapt Pi
 * lifecycle events to the Codex hook scripts and run them. Those scripts live at
 * the same repository-relative paths below `extensions/`, so the packaged copy
 * has the identical layout and the same guards run in both hosts.
 */

import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPlugin, parseFrontmatter } from './package-plugin.ts';
import { collectReferences, filesUnder, inside, isScannable, resolveLocal, toPosix } from './link-bundle.ts';
import { errorMessage, readJson } from './runtime.ts';
import type { PluginCatalog, SkillCatalog } from './types.ts';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export interface PiPackageBuild {
  readonly directory: string;
  /** Every skill directory at the package root, modules and standalone plugins alike. */
  readonly skills: string[];
  /** The plugins that also ship a prompt template, one each. */
  readonly plugins: string[];
  readonly prompts: string[];
  readonly extensions: string[];
}

/** One extension module per plugin, plus the host-integration extension, as the adapter design names them. */
const EXTENSION_NAMES = [
  'engineering',
  'scriptcat-mod-dev',
  'godot-3-dev',
  'delivery-loop',
  'azskills',
  'azskills-bucket',
] as const;

/**
 * Everything the extensions and the hooks they run need, copied at its
 * repository-relative path. The entry on the left is the source, the entry on the
 * right is its destination below `extensions/`; when both are equal the tree is
 * copied as-is.
 */
const EXTENSION_SOURCES: readonly (readonly [string, string])[] = [
  ['src/pi-extensions', 'src/pi-extensions'],
  // The host-neutral rules both hosts share. Codex hooks and Pi extensions import
  // these instead of one calling the other, so the packaged copy must carry them.
  ['src/guards', 'src/guards'],
  ['src/runtime.ts', 'src/runtime.ts'],
  ['src/types.ts', 'src/types.ts'],
  // The routing catalogue the `azskills` extension reads, at the same
  // repository-relative locations the source tree uses.
  ['src/routing-index.ts', 'src/routing-index.ts'],
  // The families the apply tool's prompt guideline is built from, so the packaged
  // copy promises exactly what `src/routing-confidence.ts` verified.
  ['src/workflow-families.ts', 'src/workflow-families.ts'],
  // The bucket audit and the manifest parser it shares with the `bucket` command:
  // one schema decides what a pin is, in both hosts and in the CLI.
  ['src/bucket-audit.ts', 'src/bucket-audit.ts'],
  ['src/bucket-manifest.ts', 'src/bucket-manifest.ts'],
  // The panel's list, filters and checkbox rules: the extension renders these
  // transitions instead of keeping its own copy of them.
  ['src/bucket-panel.ts', 'src/bucket-panel.ts'],
  ['skills.json', 'skills.json'],
  ['tools/catalog/plugins.json', 'tools/catalog/plugins.json'],
  // The bucket manifests the session-start audit reads. The installed package is
  // the only copy a Pi session has, so the pins travel with it and the audit can
  // name a missing third-party package without asking the network.
  ['bucket', 'bucket'],
  ['plugins/codex-plugin/hooks', 'plugins/codex-plugin/hooks'],
  ['plugins/codex-plugin/taste', 'plugins/codex-plugin/taste'],
  // The delivery hooks read the ledger helpers, so the packaged copy needs them
  // at the same repository-relative path.
  ['plugins/delivery-loop/scripts', 'plugins/delivery-loop/scripts'],
  // The standalone pointer hooks name `skills/<id>/SKILL.md` below their own plugin
  // directory, so the skill tree travels with them and the pointer stays a real path.
  ['plugins/scriptcat-mod-dev/codex-plugin/hooks', 'plugins/scriptcat-mod-dev/codex-plugin/hooks'],
  ['plugins/scriptcat-mod-dev/skills', 'plugins/scriptcat-mod-dev/skills'],
  ['plugins/godot-3-dev/codex-plugin/hooks', 'plugins/godot-3-dev/codex-plugin/hooks'],
  ['plugins/godot-3-dev/scripts', 'plugins/godot-3-dev/scripts'],
  ['plugins/godot-3-dev/skills', 'plugins/godot-3-dev/skills'],
  ['plugins/godot-3-dev/references', 'plugins/godot-3-dev/references'],
];

const readme = (version: string, skills: readonly string[], prompts: readonly string[], extensions: readonly string[]): string => [
  '# AzSkills for Pi',
  '',
  'Version ' + version + '. This package ships the AzSkills workflow plugins as',
  'Pi skills, one prompt template per workflow plugin, and the matching Pi extensions.',
  '',
  '- Skills: ' + skills.join(', ') + '.',
  '- Prompt templates: /' + prompts.join(', /') + '.',
  '- Extensions: ' + extensions.join(', ') + '.',
  '',
  '## Install',
  '',
  'The repository itself is a Pi package: its root package.json carries a pi',
  'manifest pointing at the committed `dist/azskills-pi` build, so installing the',
  'repository URL delivers these skills, prompt templates and extensions without',
  'building anything first:',
  '',
  '    pi install https://github.com/CYoJkoY/AzSkills',
  '',
  'From a local checkout you can install the same committed build directly, or',
  'rebuild it first with `npm run build:pi` (deterministic; `npm run check` asserts',
  'the committed tree matches the sources):',
  '',
  '    node src/package-pi.ts',
  '    pi install ./dist/azskills-pi',
  '',
  'Add `-l` to declare the package in `.pi/settings.json` instead of the user',
  'settings. Pi reads that file only after project trust is granted, so start',
  'Pi in the project and approve trust once (`/trust` or `--approve`).',
  '',
  '## What the extensions do',
  '',
  'The extensions are thin adapters, not a second implementation. Each one turns',
  'the Pi lifecycle event into the event the equivalent Codex hook already reads,',
  'runs that script from the copy under `extensions/`, and translates the answer',
  'back into a Pi result:',
  '',
  '- `engineering` — PowerShell 7 guard on shell calls, visual intent pointers, and',
  '  the taste steering recipe.',
  '- `scriptcat-mod-dev` — intent pointer plus the ScriptCat guard on browser and',
  '  MCP calls.',
  '- `godot-3-dev` — the Godot 3.x write guard and its post-write static check.',
  '- `delivery-loop` — the ledger guard, the dead-loop restart, and goal',
  '  continuation.',
  '- `azskills` — `azskills_route` for workflow routing, `azskills_skills` for the',
  '  shipped skill list, `azskills_apply` to load the workflow that fits a task, and',
  '  the `/azskills` command.',
  '- `azskills-bucket` — the `/azskills-bucket` panel that installs the pinned',
  '  third-party packages below.',
  '',
  'Extensions run with the full permissions of the Pi process, so install this',
  'package only in a repository you trust. A guard fails open when its script',
  'cannot run, exactly as it does in Codex.',
  '',
  '`windhawk-mod-dev` ships as a skill without an extension: it owns no hook.',
  'Add an MCP server by hand with `pi mcp add` when you need one.',
  '',
  '## Third-party packages',
  '',
  'AzSkills pins nine third-party Pi packages in its bucket. A package cannot',
  'install another one while it loads, so the pins travel with this package and',
  '`/azskills-bucket` installs them: it opens a terminal panel with a search line,',
  'one tab per category, and a checkbox per package, then runs `pi install` for each',
  'pinned spec and reports every result. Already installed packages are greyed out',
  'and cannot be checked. The panel is a TUI component, so it costs no tokens and',
  'never sends a message to the model.',
  '',
  'At session start the `azskills` extension counts what is missing and says so in',
  'one line that names the command; when all nine are present it stays silent and',
  'adds nothing to the session.',
  '',
  '    /azskills-bucket',
  '',
  '## Update and remove',
  '',
  '    pi update --extensions',
  '    pi remove ./dist/azskills-pi',
  '    pi remove https://github.com/CYoJkoY/AzSkills',
  '',
].join('\n');

/**
 * Copy one standalone skill into the skill channel so that it closes on itself.
 *
 * These skills reach beside their plugin: `godot-3-dev` links `../../references/…`,
 * which resolves inside `plugins/godot-3-dev` but at nothing under the package root.
 * A verbatim copy therefore ships dead links, and Pi follows them into empty space.
 * Every target outside the skill directory is copied under the skill at its
 * plugin-relative path, and the link is rewritten to where it now lands.
 */
async function shipStandaloneSkill(
  repoRoot: string,
  pluginSource: string,
  skillName: string,
  destination: string,
): Promise<void> {
  const pluginRoot = path.join(repoRoot, pluginSource);
  const skillSource = path.join(pluginRoot, 'skills', skillName);
  const skillTarget = path.join(destination, 'skills', skillName);
  await cp(skillSource, skillTarget, { recursive: true, force: true });
  // Packaged path to the file it was copied from: a reference may point at another
  // reference, and that one has to be resolved against its own original location.
  const origin = new Map<string, string>();
  for (const file of await filesUnder(skillTarget)) {
    origin.set(file, path.join(skillSource, path.relative(skillTarget, file)));
  }
  const pending = [...origin.keys()];
  for (let index = 0; index < pending.length; index += 1) {
    const file = pending[index]!;
    const sourceFile = origin.get(file)!;
    if (!isScannable(file)) continue;
    const original = await readFile(sourceFile, 'utf8');
    let text = await readFile(file, 'utf8');
    let changed = false;
    for (const reference of collectReferences(original, sourceFile)) {
      const resolved = resolveLocal(sourceFile, reference, repoRoot);
      if (resolved === null) continue;
      // A reference inside the skill directory still needs rewriting when the file
      // that holds it was copied in from beside the plugin: the copy changes that
      // file's depth, so `../skills/<name>/SKILL.md` no longer lands on SKILL.md.
      let packaged: string;
      if (inside(skillSource, resolved)) {
        packaged = path.join(skillTarget, path.relative(skillSource, resolved));
      } else {
        const relative = path.relative(pluginRoot, resolved);
        if (relative.startsWith('..')) {
          throw new Error(skillName + ': ' + reference + ' points outside its plugin, and a Pi skill cannot reach there');
        }
        packaged = path.join(skillTarget, relative);
        if (!origin.has(packaged)) {
          await mkdir(path.dirname(packaged), { recursive: true });
          await cp(resolved, packaged, { force: true });
          origin.set(packaged, resolved);
          pending.push(packaged);
        }
      }
      // Keep an anchor or query the link carried: it points inside the target file.
      const suffixAt = reference.search(/[?#]/);
      const suffix = suffixAt >= 0 ? reference.slice(suffixAt) : '';
      const link = toPosix(path.relative(path.dirname(file), packaged)) + suffix;
      for (const form of ['](', 'href="', "href='", 'src="', "src='"]) {
        const before = form + reference;
        if (!text.includes(before)) continue;
        text = text.split(before).join(form + link);
        changed = true;
      }
    }
    if (changed) await writeFile(file, text, 'utf8');
  }
}

export async function packagePi(repoRoot: string, destination: string): Promise<PiPackageBuild> {
  const catalog = await readJson<PluginCatalog>(path.join(repoRoot, 'tools/catalog/plugins.json'));
  const registry = await readJson<SkillCatalog>(path.join(repoRoot, 'skills.json'));
  const modules = catalog.plugins.filter((plugin) => plugin.kind === 'module');
  await rm(destination, { recursive: true, force: true });
  await mkdir(path.join(destination, 'prompts'), { recursive: true });
  const plugins: string[] = [];
  const skills: string[] = [];
  const prompts: string[] = [];
  for (const plugin of modules) {
    const skill = path.join(destination, 'skills', plugin.id);
    await buildPlugin(repoRoot, plugin.id, skill, 'skill');
    const contract = parseFrontmatter(await readFile(path.join(skill, 'SKILL.md'), 'utf8'));
    const name = contract.name ?? plugin.id;
    const description = contract.description ?? plugin.description;
    const prompt = [
      '---',
      'description: ' + JSON.stringify(description),
      '---',
      '',
      'Handle this request with the AzSkills `' + name + '` skill: read its SKILL.md, follow its contract, and load the reference files it names.',
      '',
      '$@',
      '',
    ].join('\n');
    await writeFile(path.join(destination, 'prompts', plugin.id + '.md'), prompt);
    plugins.push(plugin.id);
    skills.push(plugin.id);
    prompts.push(plugin.id + '.md');
  }
  // Pi discovers a skill through the description in its frontmatter, so a plugin that
  // ships only a Codex hook stays invisible to Pi without its skill at the package
  // root. Standalone plugins keep theirs under `plugins/<id>/skills/<name>`.
  for (const plugin of catalog.plugins) {
    if (plugin.kind === 'module') continue;
    for (const name of plugin.skills ?? []) {
      // Pi keeps the first skill of a duplicate name, which would silently hide one.
      if (skills.includes(name)) throw new Error('Two plugins ship a Pi skill named ' + name);
      const source = plugin.source ?? path.join('plugins', plugin.id);
      await shipStandaloneSkill(repoRoot, source, name, destination);
      const contract = parseFrontmatter(await readFile(path.join(destination, 'skills', name, 'SKILL.md'), 'utf8'));
      if (contract.name === undefined || contract.description === undefined) {
        throw new Error('Pi ignores a skill without a name and a description: ' + name);
      }
      skills.push(name);
    }
  }
  // The plugin skills are index pages that end with "open the matching contract
  // before acting"; the contracts are these module files. Shipping them keeps that
  // link resolvable inside the package and lets `azskills_apply` load a workflow
  // instead of an index.
  await cp(path.join(repoRoot, 'skills', 'modules'), path.join(destination, 'skills', 'modules'), {
    recursive: true,
    force: true,
  });
  const extensions = await writeExtensions(repoRoot, destination);
  const manifest = {
    name: 'azskills-pi',
    version: registry.version,
    description: 'AzSkills workflow skills, prompt templates and extensions as a Pi package.',
    license: 'MIT',
    type: 'module',
    keywords: ['pi-package'],
    // Pi supplies these to extensions, so they are peers, never dependencies: a
    // physical copy bypasses Pi's module mapping and duplicates its registries.
    peerDependencies: {
      '@earendil-works/pi-agent-core': '*',
      '@earendil-works/pi-ai': '*',
      '@earendil-works/pi-coding-agent': '*',
      '@earendil-works/pi-tui': '*',
      typebox: '*',
    },
    pi: {
      extensions: ['./extensions'],
      skills: ['./skills'],
      prompts: ['./prompts/*.md'],
      changelogPath: './CHANGELOG.md',
    },
    files: ['skills', 'prompts', 'extensions', 'README.md', 'CHANGELOG.md'],
  };
  await writeFile(path.join(destination, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
  await writeFile(path.join(destination, 'README.md'), readme(registry.version, skills, plugins, extensions));
  await writeChangelog(repoRoot, destination);
  return { directory: destination, skills, plugins, prompts, extensions };
}

/**
 * Write the package changelog from the repository's own release record.
 *
 * Pi shows a package's changelog after an update and parses the version from a
 * heading such as `## 1.2.0 - 2026-01-01`, so the `## 7.17.0: title` headings of
 * `docs/plugin-catalog-migration.md` are rewritten into that shape. Prose
 * sections between releases are dropped, because they carry no version.
 */
async function writeChangelog(repoRoot: string, destination: string): Promise<void> {
  const source = await readFile(path.join(repoRoot, 'docs', 'plugin-catalog-migration.md'), 'utf8');
  const versioned = /^## (\d+\.\d+\.\d+): (.*)$/;
  const output: string[] = [
    '# Changelog',
    '',
    'Generated from `docs/plugin-catalog-migration.md` when this package is built.',
    '',
  ];
  let keeping = false;
  for (const line of source.split('\n')) {
    const match = versioned.exec(line);
    if (match !== null) {
      keeping = true;
      output.push('## ' + match[1] + ' - ' + match[2], '');
      continue;
    }
    if (line.startsWith('## ')) {
      keeping = false;
      continue;
    }
    if (keeping) output.push(line);
  }
  await writeFile(
    path.join(destination, 'CHANGELOG.md'),
    output.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n',
  );
}

/**
 * Copy the extension sources and write one discoverable entry point per plugin.
 *
 * Pi discovers `extensions/*.ts` one level deep, so each plugin gets a one-line
 * re-export at the top of `extensions/` while the module keeps its
 * repository-relative path. That is what lets `hookLocation()` resolve the same
 * roots in the package as in the repository.
 */
async function writeExtensions(repoRoot: string, destination: string): Promise<string[]> {
  const root = path.join(destination, 'extensions');
  await mkdir(root, { recursive: true });
  for (const [from, to] of EXTENSION_SOURCES) {
    await cp(path.join(repoRoot, ...from.split('/')), path.join(root, ...to.split('/')), { recursive: true });
  }
  for (const name of EXTENSION_NAMES) {
    await writeFile(path.join(root, name + '.ts'), "export { default } from './src/pi-extensions/" + name + ".ts';\n");
  }
  return [...EXTENSION_NAMES];
}

async function tree(directory: string, base = directory): Promise<string[]> {
  const output: string[] = [];
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, item.name);
    if (item.isDirectory()) output.push(...await tree(full, base));
    else output.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return output.sort();
}

async function sameTree(a: string, b: string): Promise<boolean> {
  const [left, right] = [await tree(a), await tree(b)];
  if (left.join('\n') !== right.join('\n')) return false;
  for (const name of left) {
    if (!(await readFile(path.join(a, name))).equals(await readFile(path.join(b, name)))) return false;
  }
  return true;
}

const isMain = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const option = (key: string): string => {
    const index = args.indexOf(key);
    if (index < 0) return '';
    const result = args[index + 1];
    if (!result || result.startsWith('--')) throw new Error(key + ' requires a value');
    return result;
  };
  try {
    if (args.includes('--help') || args.includes('-h')) {
      console.log([
        'Usage: node src/package-pi.ts [--output <directory>] [--check]',
        '',
        'Builds the Pi package from the module plugins:',
        '  <output>/azskills-pi/package.json (pi key, pi-package keyword)',
        '  <output>/azskills-pi/skills/<id>/SKILL.md plus its reference closure',
        '  <output>/azskills-pi/prompts/<id>.md (flat prompt templates)',
        '  <output>/azskills-pi/extensions/<plugin>.ts plus the hook closure it runs',
        '  --check builds into a temporary directory and compares the result',
      ].join('\n'));
      process.exit(0);
    }
    const outputRoot = path.resolve(option('--output') || path.join(repositoryRoot, 'dist'));
    const destination = path.join(outputRoot, 'azskills-pi');
    if (args.includes('--check')) {
      const staging = await mkdtemp(path.join(tmpdir(), 'azskills-pi-check-'));
      try {
        await packagePi(repositoryRoot, path.join(staging, 'azskills-pi'));
        if (!await sameTree(path.join(staging, 'azskills-pi'), destination)) throw new Error('Pi package is stale or missing; run node src/package-pi.ts');
      } finally {
        await rm(staging, { recursive: true, force: true });
      }
      console.log('Pi package at ' + destination + ' matches the catalog build.');
    } else {
      const built = await packagePi(repositoryRoot, destination);
      console.log('Built Pi package at ' + built.directory + ': ' + built.skills.length + ' skills, ' + built.prompts.length + ' prompt templates, ' + built.extensions.length + ' extensions.');
    }
  } catch (error) {
    console.error('AzSkills Pi package: ' + errorMessage(error));
    process.exitCode = 1;
  }
}
