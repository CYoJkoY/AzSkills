/*
 * Builds the AzSkills Pi package: one skill per workflow plugin plus one
 * prompt template per plugin.
 *
 * A Pi package is an ordinary directory. This one uses the conventional
 * `skills/` and `prompts/` directories, so Pi discovers both without a
 * settings entry. It ships no `extensions/` directory on purpose: Pi
 * extensions run with the full permissions of the Pi process.
 */

import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPlugin, parseFrontmatter } from './package-plugin.ts';
import { errorMessage, readJson } from './runtime.ts';
import type { PluginCatalog, SkillCatalog } from './types.ts';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export interface PiPackageBuild {
  readonly directory: string;
  readonly plugins: string[];
  readonly prompts: string[];
}

const readme = (version: string, plugins: readonly string[]): string => [
  '# AzSkills for Pi',
  '',
  'Version ' + version + '. This package ships the AzSkills workflow plugins as',
  'Pi skills, plus one prompt template per plugin.',
  '',
  '- Skills: ' + plugins.join(', ') + '.',
  '- Prompt templates: /' + plugins.join(', /') + '.',
  '',
  '## Install',
  '',
  '    node scripts/package-pi.ts',
  '    pi install ./dist/azskills-pi',
  '',
  'Add `-l` to declare the package in `.pi/settings.json` instead of the user',
  'settings. Pi reads that file only after project trust is granted, so start',
  'Pi in the project and approve trust once (`/trust` or `--approve`).',
  '',
  '## What is not included',
  '',
  'There is no `extensions/` directory. Pi extensions run with the full',
  'permissions of the Pi process and can override built-in tools, so the',
  'Codex and Claude hooks are not ported: the PowerShell 7 guard, the',
  'ScriptCat guard, the Godot write guard, the visual and Serena intent',
  'pointers, and the delivery-loop state guard, dead-loop restart, and goal',
  'continuation stay in the Codex and Claude marketplaces.',
  '',
  'The four standalone plugins (godot-3-dev, windhawk-mod-dev, serena, and',
  'scriptcat-mod-dev) are not packaged because they carry hooks or MCP',
  'servers. Add an MCP server by hand with `pi mcp add` when you need it.',
  '',
  '## Update and remove',
  '',
  '    pi update --extensions',
  '    pi remove ./dist/azskills-pi',
  '',
].join('\n');

export async function packagePi(repoRoot: string, destination: string): Promise<PiPackageBuild> {
  const catalog = await readJson<PluginCatalog>(path.join(repoRoot, 'catalog/plugins.json'));
  const registry = await readJson<SkillCatalog>(path.join(repoRoot, 'skills.json'));
  const modules = catalog.plugins.filter((plugin) => plugin.kind === 'module');
  await rm(destination, { recursive: true, force: true });
  await mkdir(path.join(destination, 'prompts'), { recursive: true });
  const plugins: string[] = [];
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
    prompts.push(plugin.id + '.md');
  }
  const manifest = {
    name: 'azskills-pi',
    version: registry.version,
    description: 'AzSkills workflow skills and prompt templates as a Pi package.',
    license: 'MIT',
    keywords: ['pi-package'],
    pi: { skills: ['./skills'], prompts: ['./prompts/*.md'] },
    files: ['skills', 'prompts', 'README.md'],
  };
  await writeFile(path.join(destination, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
  await writeFile(path.join(destination, 'README.md'), readme(registry.version, plugins));
  return { directory: destination, plugins, prompts };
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
        'Usage: node scripts/package-pi.ts [--output <directory>] [--check]',
        '',
        'Builds the Pi package from the module plugins:',
        '  <output>/azskills-pi/package.json (pi key, pi-package keyword)',
        '  <output>/azskills-pi/skills/<id>/SKILL.md plus its reference closure',
        '  <output>/azskills-pi/prompts/<id>.md (flat prompt templates)',
        '  no extensions/ directory: Pi extensions run with full permissions',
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
        if (!await sameTree(path.join(staging, 'azskills-pi'), destination)) throw new Error('Pi package is stale or missing; run node scripts/package-pi.ts');
      } finally {
        await rm(staging, { recursive: true, force: true });
      }
      console.log('Pi package at ' + destination + ' matches the catalog build.');
    } else {
      const built = await packagePi(repositoryRoot, destination);
      console.log('Built Pi package at ' + built.directory + ': ' + built.plugins.length + ' skills, ' + built.prompts.length + ' prompt templates.');
    }
  } catch (error) {
    console.error('AzSkills Pi package: ' + errorMessage(error));
    process.exitCode = 1;
  }
}
