/*
 * Pi host tests: the registry entry, the generated guide, the Pi package
 * builder, and the installer against Pi's native skill directories.
 *
 * Pass --static to run only the fast registry and guide assertions. The full
 * run (default) also builds the package and exercises install-skills.ts on a
 * throwaway project, so it needs a writable temp directory but never a `pi`
 * executable and never touches settings.json, trust.json, or auth.json.
 */

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packagePi } from './package-pi.ts';
import { collectReferences, filesUnder, isScannable, resolveLocal, toPosix } from './link-bundle.ts';
import { errorCode, readJson } from './runtime.ts';
import type { IntegrationRegistry, IntegrationTool, PluginCatalog, SkillCatalog, SkillManifest } from './types.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const staticOnly = process.argv.includes('--static');

const exists = async (file: string): Promise<boolean> => {
  try {
    await stat(file);
    return true;
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return false;
    throw error;
  }
};

// --- Registry and guide assertions (also run under --static) ----------------

const registry = await readJson<IntegrationRegistry>(path.join(root, 'tools/integrations/tools.json'));
const catalog = await readJson<PluginCatalog>(path.join(root, 'tools/catalog/plugins.json'));
const skills = await readJson<SkillCatalog>(path.join(root, 'skills.json'));
const moduleIds = catalog.plugins.filter((plugin) => plugin.kind === 'module').map((plugin) => plugin.id);
const standaloneIds = catalog.plugins.filter((plugin) => plugin.kind === 'standalone').map((plugin) => plugin.id);

const pi = registry.tools.find((tool) => tool.id === 'pi') as IntegrationTool | undefined;
assert.ok(pi, 'The registry must keep the pi entry');
assert.equal(pi.name, 'Pi', 'The Pi name stays for validate-integrations expectedNames');
assert.equal(pi.mechanism, 'shared-skills', 'Pi keeps the filesystem mechanism so managed() and the schema stay unchanged');
assert.equal(pi.target, '.pi/skills', 'Project target is the Pi-native skill directory');
assert.equal(pi.userTarget, '~/.pi/agent/skills', 'User target is the Pi-native skill directory');
assert.ok(pi.source.startsWith('https://') && pi.source.includes('pi.dev'), 'Pi source must cite the official site, not a third-party agents file');
assert.equal(pi.configTarget, null, 'The installer never writes a Pi config file automatically');
assert.equal(pi.automation, 'managed-copy', 'Pi installs by copying files');
assert.equal(pi.detection, 'target-directory', 'Pi is detected by its target directory');
assert.deepEqual(pi.verification, ['filesystem', 'trust-gated-discovery', 'invocation'], 'Verification names the trust-gated discovery stage');

const piGuide = await readFile(path.join(root, 'tools/integrations/guides/pi.md'), 'utf8');
assert.ok(piGuide.includes('.pi/skills'), 'Guide names the project skill directory');
assert.ok(piGuide.includes('~/.pi/agent/skills'), 'Guide names the user skill directory');
assert.ok(piGuide.includes('project trust'), 'Guide explains trust-gated project loading');
assert.ok(piGuide.includes('pi install ./dist/azskills-pi'), 'Guide shows the Pi package install');
assert.ok(piGuide.includes('pi remove'), 'Guide shows how to remove the package');
assert.ok(piGuide.includes('node src/package-pi.ts'), 'Guide points at the Pi package builder');
assert.equal(piGuide.includes('Restart Pi and ask it to enumerate available skills'), false, 'Guide no longer uses the stale generic verification line');
assert.equal(piGuide.includes('install `delivery-loop` through the Codex plugin marketplace'), false, 'Pi guide must not misdirect users to the Codex marketplace');
assert.equal(piGuide.includes('install it through the Codex plugin marketplace'), false, 'Pi guide must not carry the Codex-only standalone hint');

const indexReadme = await readFile(path.join(root, 'tools/integrations/README.md'), 'utf8');
assert.ok(indexReadme.includes('| [Pi](guides/pi.md) | Pi native skills and Pi packages |'), 'Integration index labels Pi as a native host');

console.log('Pi registry and guide checks passed: native targets, official source, trust-gated verification stages, and a Pi-specific guide.');

// --- Root Pi package: the git-install entry point ---------------------------
// A user adds this repository's URL to Pi, so the REPOSITORY ROOT is the package
// Pi reads. Without a pi manifest there, Pi falls back to directory auto-discovery
// and finds only the single catalog skills/SKILL.md. The manifest must point at the
// committed build, and that build must really hold every skill, prompt and
// extension, or a clean clone silently exposes almost nothing.
const rootManifest = await readJson<{
  keywords?: string[];
  pi?: { extensions?: string[]; skills?: string[]; prompts?: string[]; changelogPath?: string };
}>(path.join(root, 'package.json'));
assert.ok((rootManifest.keywords ?? []).includes('pi-package'), 'Root package.json carries the pi-package keyword so the repository root is a Pi package');
assert.deepEqual(rootManifest.pi?.skills, ['./dist/azskills-pi/skills'], 'The root pi key points at the committed skills build');
assert.deepEqual(rootManifest.pi?.extensions, ['./dist/azskills-pi/extensions'], 'The root pi key points at the committed extensions build');
assert.deepEqual(rootManifest.pi?.prompts, ['./dist/azskills-pi/prompts/*.md'], 'The root pi key points at the committed prompt templates');

const packagedRoot = path.join(root, 'dist/azskills-pi');
assert.equal(await exists(path.join(packagedRoot, 'package.json')), true, 'The committed Pi build is present so a git clone can expose it');
const expectedSkills = [
  ...moduleIds,
  ...catalog.plugins.flatMap((plugin) => (plugin.kind === 'module' ? [] : (plugin.skills ?? []))),
];
for (const name of expectedSkills) {
  assert.equal(await exists(path.join(packagedRoot, 'skills', name, 'SKILL.md')), true, 'The committed build ships skill: ' + name);
}
const committedPrompts = (await readdir(path.join(packagedRoot, 'prompts'))).filter((file) => file.endsWith('.md'));
assert.equal(committedPrompts.length, moduleIds.length, 'The committed build ships one prompt template per module plugin');
const committedExtensions = (await readdir(path.join(packagedRoot, 'extensions'), { withFileTypes: true }))
  .filter((entry) => entry.isFile() && entry.name.endsWith('.ts'))
  .map((entry) => entry.name.replace(/\.ts$/, ''));
assert.deepEqual(
  [...committedExtensions].sort(),
  ['azskills', 'azskills-bucket', 'delivery-loop', 'engineering', 'godot-3-dev', 'scriptcat-mod-dev'],
  'The committed build ships every extension Pi loads, the bucket panel included',
);
// The panel renders its list from the packaged state layer, so the build has to
// carry it next to the manifests it reads.
assert.equal(
  await exists(path.join(packagedRoot, 'extensions', 'src', 'bucket-panel.ts')),
  true,
  'The committed build ships the panel state the /azskills-bucket command renders',
);
assert.equal(
  await exists(path.join(packagedRoot, 'extensions', 'src', 'pi-extensions', 'azskills-bucket.ts')),
  true,
  'The committed build ships the /azskills-bucket extension module',
);
assert.equal(await exists(path.join(packagedRoot, 'CHANGELOG.md')), true, 'The committed build ships the changelog the root pi key points at');
// The session-start bucket audit reads the pins from inside the installed package,
// so the committed build has to carry them: a package cannot read the repository it
// came from.
const repositoryManifests = (await readdir(path.join(root, 'bucket'))).filter((name) => name.endsWith('.json')).sort();
const packagedManifests = (await readdir(path.join(packagedRoot, 'extensions', 'bucket'))).filter((name) =>
  name.endsWith('.json'),
).sort();
assert.deepEqual(packagedManifests, repositoryManifests, 'The committed build ships every bucket manifest');
for (const name of packagedManifests) {
  assert.equal(
    (await readFile(path.join(packagedRoot, 'extensions', 'bucket', name))).equals(await readFile(path.join(root, 'bucket', name))),
    true,
    'The packaged manifest is byte-identical to the pin it came from: ' + name,
  );
  const manifest = JSON.parse(await readFile(path.join(packagedRoot, 'extensions', 'bucket', name), 'utf8')) as {
    category?: string;
  };
  assert.equal(
    typeof manifest.category,
    'string',
    'The packaged pin carries the category the panel tabs on: ' + name,
  );
}

// A shipped skill whose reference link dangles loads in Pi but sends the model to
// an empty file. Standalone skills are copied with their references, so every link
// in them must resolve inside the package. Module skills document their shared
// system in the repository, so their closure is checked on SKILL.md, the file a
// model reads first, not on the nested docs that deliberately route readers back
// to the repository sources.
const standaloneSkillNames = catalog.plugins.flatMap((plugin) =>
  plugin.kind === 'module' ? [] : (plugin.skills ?? []),
);
let closureLinks = 0;
for (const name of expectedSkills) {
  const directory = path.join(packagedRoot, 'skills', name);
  const files = standaloneSkillNames.includes(name)
    ? await filesUnder(directory)
    : [path.join(directory, 'SKILL.md')];
  for (const file of files) {
    if (!isScannable(file)) continue;
    const content = await readFile(file, 'utf8');
    for (const reference of collectReferences(content, file)) {
      const resolved = resolveLocal(file, reference, packagedRoot);
      if (resolved === null) continue; // an external URL or an in-file anchor
      assert.equal(
        await exists(resolved),
        true,
        'A packaged skill link resolves: ' + toPosix(path.relative(root, file)) + ' -> ' + reference,
      );
      closureLinks += 1;
    }
  }
}
assert.ok(closureLinks > 0, 'The reference-closure check inspected real links');
console.log(
  `Root Pi package checks passed: the committed build backs the root pi key with ${expectedSkills.length} skills, ` +
    `${committedPrompts.length} prompt templates and ${committedExtensions.length} extensions, and ${closureLinks} skill links resolve.`,
);

if (!staticOnly) {
  // --- Package builder assertions -----------------------------------------

  const temp = await mkdtemp(path.join(tmpdir(), 'azskills-pi-'));
  try {
    const built = await packagePi(root, path.join(temp, 'azskills-pi'));
    assert.deepEqual([...built.plugins].sort(), [...moduleIds].sort(), 'One prompt template per module plugin');
    const standaloneSkills = ['godot-3-dev', 'windhawk-mod-dev', 'scriptcat-userscript'];
    assert.deepEqual(
      [...built.skills].sort(),
      [...moduleIds, ...standaloneSkills].sort(),
      'The skill channel carries module plugins and standalone plugins alike',
    );
    assert.equal(new Set(built.skills).size, built.skills.length, 'No two skills share a directory name, which Pi would silently collapse');
    assert.equal(built.prompts.length, moduleIds.length, 'One prompt template per module plugin');

    // Pi reads a skill only when its frontmatter names it and describes it: a skill
    // without a description is skipped without a message, so assert it here.
    for (const name of built.skills) {
      const text = await readFile(path.join(temp, 'azskills-pi/skills', name, 'SKILL.md'), 'utf8');
      const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
      assert.ok(front, 'A packaged skill opens with frontmatter: ' + name);
      assert.match(String(front?.[1]), /^name:\s*\S/m, 'The skill declares a name: ' + name);
      assert.match(String(front?.[1]), /^description:\s*\S/m, 'The skill declares the description Pi routes on: ' + name);
    }

    const manifestText = await readFile(path.join(temp, 'azskills-pi/package.json'), 'utf8');
    const manifest = JSON.parse(manifestText) as {
      name: string;
      version: string;
      keywords?: string[];
      files?: string[];
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
      pi?: { extensions?: string[]; skills?: string[]; prompts?: string[]; changelogPath?: string };
    };
    assert.equal(manifest.name, 'azskills-pi');
    assert.equal(manifest.version, skills.version, 'Package version follows skills.json');
    assert.ok((manifest.keywords ?? []).includes('pi-package'), 'The pi-package keyword puts the package in the Pi gallery');
    assert.deepEqual(manifest.pi?.skills, ['./skills'], 'The pi key declares the skills directory');
    assert.deepEqual(manifest.pi?.prompts, ['./prompts/*.md'], 'The pi key declares the flat prompt templates');
    assert.deepEqual(manifest.pi?.extensions, ['./extensions'], 'The pi key declares the packaged extensions');
    assert.ok((manifest.files ?? []).includes('skills'), 'The package ships its skills directory');
    assert.ok((manifest.files ?? []).includes('extensions'), 'The package ships its extensions directory');
    assert.ok((manifest.files ?? []).includes('CHANGELOG.md'), 'The package ships the changelog the pi key points at');
    assert.equal(manifest.pi?.changelogPath, './CHANGELOG.md', 'The pi key points at a packaged changelog');
    const hostPackages = [
      '@earendil-works/pi-agent-core',
      '@earendil-works/pi-ai',
      '@earendil-works/pi-coding-agent',
      '@earendil-works/pi-tui',
      'typebox',
    ];
    for (const host of hostPackages) {
      assert.equal(manifest.peerDependencies?.[host], '*', 'A host-provided package is a peer: ' + host);
      assert.equal(
        manifest.dependencies?.[host],
        undefined,
        'A host-provided package must never be a dependency: ' + host,
      );
    }
    const changelog = await readFile(path.join(temp, 'azskills-pi/CHANGELOG.md'), 'utf8');
    assert.match(changelog, /^## \d+\.\d+\.\d+ - /m, 'The changelog uses version headings Pi can parse');
    assert.equal(changelog.includes('## 7.17.0:'), false, 'Release headings are rewritten to the dash form');

    for (const id of moduleIds) {
      const skillFile = path.join(temp, 'azskills-pi/skills', id, 'SKILL.md');
      assert.equal(await exists(skillFile), true, 'Each module plugin ships SKILL.md: ' + id);
      const text = await readFile(skillFile, 'utf8');
      assert.match(text, new RegExp('^---\\nname: ' + id + '\\n'), 'Skill frontmatter keeps the plugin name: ' + id);
      const promptFile = path.join(temp, 'azskills-pi/prompts', id + '.md');
      assert.equal(await exists(promptFile), true, 'Each module plugin ships a prompt template: ' + id);
      const prompt = await readFile(promptFile, 'utf8');
      assert.match(prompt, /^---\ndescription: /, 'Prompt template starts with a description frontmatter: ' + id);
      assert.ok(prompt.includes('$@'), 'Prompt template forwards its arguments: ' + id);
    }
    for (const entry of catalog.plugins) {
      if (entry.kind === 'module') continue;
      for (const name of entry.skills ?? []) {
        assert.equal(
          await exists(path.join(temp, 'azskills-pi/skills', name, 'SKILL.md')),
          true,
          'A standalone plugin ships its skill to Pi, not only its hook: ' + name,
        );
      }
    }
    assert.equal(
      await exists(path.join(temp, 'azskills-pi/skills', 'scriptcat-mod-dev')),
      false,
      'A plugin id is not a skill directory when the plugin names its skills differently',
    );
    assert.deepEqual(
      [...built.extensions].sort(),
      ['azskills', 'azskills-bucket', 'delivery-loop', 'engineering', 'godot-3-dev', 'scriptcat-mod-dev'],
      'The package ships one extension per plugin, the azskills host-integration extension, and the bucket panel',
    );
    assert.equal(await exists(path.join(temp, 'azskills-pi/extensions')), true, 'The package ships an extensions directory');
    const readme = await readFile(path.join(temp, 'azskills-pi/README.md'), 'utf8');
    assert.ok(readme.includes('Extensions: '), 'The package README lists the shipped extensions');
    assert.ok(readme.includes('delivery-loop` — the ledger guard'), 'The package README explains what the delivery extension does');
    assert.ok(readme.includes('pi update --extensions'), 'The package README documents the update command');

    // --- Installer against the Pi-native directories ----------------------

    const project = path.join(temp, 'project');
    await mkdir(project);
    const installCli = (args: string[], pass = true): string => {
      const result = spawnSync(process.execPath, ['src/install-skills.ts', ...args], { cwd: root, encoding: 'utf8', timeout: 120000 });
      if (result.error) throw result.error;
      assert.equal(result.status === 0, pass, result.stdout + result.stderr);
      return result.stdout + result.stderr;
    };

    const output = installCli(['--tool', 'pi', '--mode', 'project', '--project', project, '--plugin', 'engineering', '--yes']);
    assert.ok(output.includes('project trust'), 'The project install reminds the user to grant trust');
    const skillsRoot = path.join(project, '.pi', 'skills');
    assert.equal(await exists(path.join(skillsRoot, 'engineering', 'SKILL.md')), true, 'Pi install writes the native .pi/skills directory');
    const manifestAfterInstall = await readJson<SkillManifest>(path.join(skillsRoot, '.azskills-manifest.json'));
    assert.equal(manifestAfterInstall.schemaVersion, 4, 'Pi install keeps the schema 4 manifest');
    assert.deepEqual(manifestAfterInstall.plugins, ['engineering'], 'Pi install records the selected plugin');

    assert.match(
      installCli(['--tool', 'pi', '--mode', 'project', '--project', project, '--plugin', 'engineering', '--yes']),
      /already current/,
      'A repeat install is a no-op',
    );

    installCli(['--uninstall', '--target', skillsRoot, '--yes']);
    assert.equal(await exists(path.join(skillsRoot, 'engineering')), false, 'Uninstall removes the managed plugin directory');

    // The compatibility target still installs into an Agent Skills folder Pi reads.
    const compatTarget = path.join(temp, 'compat', '.agents', 'skills');
    installCli(['--target', compatTarget, '--plugin', 'design', '--yes']);
    assert.equal(await exists(path.join(compatTarget, 'design', 'SKILL.md')), true, '--target keeps the shared Agent Skills path working');
  } finally {
    await rm(temp, { recursive: true, force: true });
  }

  // A build users are told to install must be the build the sources describe. Two
  // builds from the same sources have to agree file for file, or `dist/` drifts
  // silently because nothing tracks it.
  const twice = await mkdtemp(path.join(tmpdir(), 'azskills-pi-twice-'));
  try {
    const first = await packagePi(root, path.join(twice, 'a'));
    const second = await packagePi(root, path.join(twice, 'b'));
    const files = async (directory: string): Promise<string[]> => {
      const out: string[] = [];
      const walk = async (current: string): Promise<void> => {
        for (const entry of await readdir(current, { withFileTypes: true })) {
          const full = path.join(current, entry.name);
          if (entry.isDirectory()) await walk(full);
          else out.push(path.relative(directory, full).split(path.sep).join('/'));
        }
      };
      await walk(directory);
      return out.sort();
    };
    const a = await files(first.directory);
    assert.deepEqual(await files(second.directory), a, 'Two builds of the same sources ship the same file list');
    for (const file of a) {
      const [left, right] = await Promise.all([
        readFile(path.join(first.directory, file), 'utf8'),
        readFile(path.join(second.directory, file), 'utf8'),
      ]);
      assert.equal(right, left, 'A repeated build leaves this file unchanged: ' + file);
    }
  } finally {
    await rm(twice, { recursive: true, force: true });
  }

  console.log('Pi package and installer tests passed: package.json pi key, skills plus prompts plus extensions, native .pi/skills install, schema 4 manifest, idempotent re-run, a byte-identical repeated build, uninstall, and the shared-target compatibility path.');
}
