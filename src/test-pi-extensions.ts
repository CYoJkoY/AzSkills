/*
 * Pi extension tests: every extension registers the lifecycle events its plugin
 * needs, and the behaviour behind those events is the behaviour the Codex hook
 * already has, because the extension runs that hook instead of re-implementing it.
 *
 * The tests build a real Pi package and load the extension from it, so they also
 * prove that the packaged `extensions/` closure is complete: every hook script,
 * every import it makes, and every skill path pointer it names resolves in the
 * shipped directory. No `pi` executable is required.
 */

import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';
import { packagePi } from './package-pi.ts';
import type { PiExtensionApi, PiExtensionContext } from './pi-extensions/hook-runner.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

interface Registered {
  readonly name: string;
  readonly handler: (event: unknown, context: PiExtensionContext) => unknown;
}

/** Minimal stand-in for the Pi extension API: records handlers, captures messages. */
function fakeApi(): { api: PiExtensionApi; handlers: Registered[]; messages: unknown[] } {
  const handlers: Registered[] = [];
  const messages: unknown[] = [];
  const api: PiExtensionApi = {
    on(name, handler) {
      handlers.push({ name, handler: handler as Registered['handler'] });
    },
    sendMessage(message) {
      messages.push(message);
    },
  };
  return { api, handlers, messages };
}

const context: PiExtensionContext = {
  cwd: root,
  sessionManager: { getSessionId: () => 'test-session' },
};

const find = (handlers: readonly Registered[], name: string): Registered => {
  const found = handlers.find((entry) => entry.name === name);
  assert.ok(found, 'The extension must register ' + name);
  return found as Registered;
};

type Loaded = { default: (api: PiExtensionApi) => void };

const load = async (directory: string, name: string): Promise<Loaded> =>
  (await import(pathToFileURL(path.join(directory, 'extensions', name + '.ts')).href)) as Loaded;

/** Answer of a `tool_call` handler: either nothing, or a block with a reason. */
const block = (value: unknown): { block?: boolean; reason?: string } | null =>
  typeof value === 'object' && value !== null ? (value as { block?: boolean; reason?: string }) : null;

/** The skill file a pointer hook tells the agent to open, if it names one. */
const namedSkill = (content: string): string => {
  const match = /Open (\S+SKILL\.md)/.exec(content);
  assert.ok(match, 'The pointer names a SKILL.md file: ' + content.slice(0, 120));
  return String(match?.[1]);
};
const isFile = async (file: string): Promise<boolean> => {
  try {
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
};

const temp = await mkdtemp(path.join(tmpdir(), 'azskills-pi-ext-'));
try {
  const built = await packagePi(root, path.join(temp, 'azskills-pi'));
  const directory = built.directory;

  // --- Packaging ----------------------------------------------------------

  assert.deepEqual(
    [...built.extensions].sort(),
    ['delivery-loop', 'engineering', 'godot-3-dev', 'scriptcat-mod-dev', 'serena'],
    'The package ships one extension per plugin that owns hooks',
  );
  const manifest = JSON.parse(await readFile(path.join(directory, 'package.json'), 'utf8')) as {
    type?: string;
    pi?: { extensions?: string[] };
    files?: string[];
  };
  assert.equal(manifest.type, 'module', 'The package declares ESM so Pi loads the extensions without a reparse');
  assert.deepEqual(manifest.pi?.extensions, ['./extensions'], 'The pi key declares the extension directory');
  assert.ok((manifest.files ?? []).includes('extensions'), 'The package ships its extensions directory');

  for (const name of built.extensions) {
    const shim = await readFile(path.join(directory, 'extensions', name + '.ts'), 'utf8');
    assert.equal(shim, "export { default } from './src/pi-extensions/" + name + ".ts';\n", 'Each extension has a one-line entry point: ' + name);
    await stat(path.join(directory, 'extensions', 'src', 'pi-extensions', name + '.ts'));
  }
  // The closure the extensions spawn or import; a missing entry breaks the package silently.
  for (const file of [
    'src/runtime.ts',
    'src/types.ts',
    'src/pi-extensions/hook-runner.ts',
    'plugins/codex-plugin/hooks/guard.ts',
    'plugins/codex-plugin/hooks/powershell-guard.ts',
    'plugins/codex-plugin/hooks/visual-intent.ts',
    'plugins/codex-plugin/hooks/delivery-guard.ts',
    'plugins/codex-plugin/hooks/delivery-stop.ts',
    'plugins/codex-plugin/taste/hooks/steer.ts',
    'plugins/serena/codex-plugin/hooks/serena-intent.ts',
    'plugins/scriptcat-mod-dev/codex-plugin/hooks/scriptcat-guard.ts',
    'plugins/godot-3-dev/codex-plugin/hooks/godot3-guard.ts',
    'plugins/godot-3-dev/scripts/check-godot-3x.ts',
  ]) {
    await stat(path.join(directory, 'extensions', ...file.split('/')));
  }

  // --- Registration -------------------------------------------------------

  const expected: Record<string, string[]> = {
    engineering: ['before_agent_start', 'tool_call'],
    serena: ['before_agent_start'],
    'scriptcat-mod-dev': ['before_agent_start', 'tool_call'],
    'godot-3-dev': ['tool_call', 'tool_result'],
    'delivery-loop': ['session_start', 'before_agent_start', 'tool_call', 'agent_before_settle'],
  };
  const loaded = new Map<string, ReturnType<typeof fakeApi>>();
  for (const [name, events] of Object.entries(expected)) {
    const module = await load(directory, name);
    const fake = fakeApi();
    module.default(fake.api);
    assert.deepEqual([...fake.handlers.map((entry) => entry.name)].sort(), [...events].sort(), 'Registered events for ' + name);
    loaded.set(name, fake);
  }

  // --- Behaviour: the guards answer exactly as they do under Codex ---------

  const engineering = loaded.get('engineering') as ReturnType<typeof fakeApi>;
  const engineeringCall = find(engineering.handlers, 'tool_call').handler as (
    event: unknown,
    ctx: PiExtensionContext,
  ) => unknown;
  const denied = block(
    await engineeringCall({ toolName: 'bash', input: { command: 'powershell.exe -NoProfile -Command "Get-ChildItem"' } }, context),
  );
  assert.equal(denied?.block, true, 'The PowerShell 7 guard blocks Windows PowerShell 5.1');
  assert.match(String(denied?.reason), /PowerShell 7/, 'The block explains the PowerShell 7 rule');
  assert.equal(
    block(await engineeringCall({ toolName: 'bash', input: { command: 'pwsh -NoLogo -NoProfile -Command "Get-ChildItem"' } }, context)),
    null,
    'A PowerShell 7 command is allowed',
  );

  const engineeringPrompt = find(engineering.handlers, 'before_agent_start').handler as (
    event: unknown,
    ctx: PiExtensionContext,
  ) => unknown;
  const pointer = engineeringPrompt(
    { messageType: 'user', prompt: 'Please design the interface and the design tokens for this dashboard' },
    context,
  ) as { message?: { content?: string } } | undefined;
  assert.match(String(pointer?.message?.content ?? ''), /<azskills-visual-pointer plugin="design">/, 'A design prompt gets the visual pointer');
  assert.equal(
    await isFile(namedSkill(String(pointer?.message?.content ?? ''))),
    true,
    'The visual pointer names a skill file the package actually carries',
  );
  const unrelated = engineeringPrompt({ messageType: 'user', prompt: 'Run the unit tests' }, context) as
    | { message?: { content?: string } }
    | undefined;
  const unrelatedText = String(unrelated?.message?.content ?? '');
  assert.equal(unrelatedText.includes('azskills-visual-pointer'), false, 'An unrelated prompt gets no visual pointer');
  assert.match(unrelatedText, /gpt-with-taste-user-steer/, 'The taste steering recipe rides on every prompt, as it does in Codex');
  assert.match(unrelatedText, /Reconnect this input/, 'The steering recipe arrives with its body, not an empty wrapper');

  const serena = loaded.get('serena') as ReturnType<typeof fakeApi>;
  const serenaPrompt = find(serena.handlers, 'before_agent_start').handler as (event: unknown, ctx: PiExtensionContext) => unknown;
  const serenaPointer = serenaPrompt({ messageType: 'user', prompt: 'Find all references to the parseConfig symbol and show the call chain' }, context) as
    | { message?: { content?: string } }
    | undefined;
  assert.match(String(serenaPointer?.message?.content ?? ''), /plugin="serena"/, 'A code-intelligence prompt gets the Serena pointer');
  assert.equal(
    await isFile(namedSkill(String(serenaPointer?.message?.content ?? ''))),
    true,
    'The Serena pointer names the skill file shipped beside its hook',
  );

  const scriptcat = loaded.get('scriptcat-mod-dev') as ReturnType<typeof fakeApi>;
  const scriptcatPointer = find(scriptcat.handlers, 'before_agent_start').handler as (event: unknown, ctx: PiExtensionContext) => unknown;
  const scriptcatText = String(
    (scriptcatPointer({ messageType: 'user', prompt: 'Use sctl to click the login button in the browser tab' }, context) as
      | { message?: { content?: string } }
      | undefined)?.message?.content ?? '',
  );
  assert.match(scriptcatText, /plugin="scriptcat-mod-dev"/, 'A browser prompt gets the ScriptCat pointer');
  assert.equal(await isFile(namedSkill(scriptcatText)), true, 'The ScriptCat pointer names the skill file shipped beside its hook');
  const scriptcatCall = find(scriptcat.handlers, 'tool_call').handler as (event: unknown, ctx: PiExtensionContext) => unknown;
  const destructive = block(
    await scriptcatCall({ toolName: 'mcp__scriptcat__cookies', input: { action: 'rm', confirm: false } }, context),
  );
  assert.equal(destructive?.block, true, 'A destructive ScriptCat call without confirm is blocked');
  assert.match(String(destructive?.reason), /confirm/, 'The block names the confirm requirement');
  assert.equal(
    block(await scriptcatCall({ toolName: 'mcp__scriptcat__cookies', input: { action: 'get' } }, context)),
    null,
    'A read-only ScriptCat call is allowed',
  );

  const godot = loaded.get('godot-3-dev') as ReturnType<typeof fakeApi>;
  const godotPrompt = find(godot.handlers, 'tool_call').handler as (event: unknown, ctx: PiExtensionContext) => unknown;
  const godotAnswer = block(
    await godotPrompt({ toolName: 'write', input: { path: 'scenes/player.gd', content: 'extends KinematicBody2D\n' } }, context),
  );
  assert.equal(godotAnswer === null || godotAnswer.block === true, true, 'The Godot guard answers a Godot write without crashing');

  const delivery = loaded.get('delivery-loop') as ReturnType<typeof fakeApi>;
  const deliveryPrompt = find(delivery.handlers, 'before_agent_start').handler as (event: unknown, ctx: PiExtensionContext) => unknown;
  const hygiene = deliveryPrompt({ messageType: 'user', prompt: 'Implement the issue and open a pull request' }, context) as
    | { message?: { content?: string } }
    | undefined;
  assert.match(String(hygiene?.message?.content ?? ''), /output/i, 'The delivery prompt injects the output-hygiene rule');

  console.log(
    'Pi extension tests passed: 5 extensions ship in the package with a complete hook closure, each registers its events, and the PowerShell, ScriptCat, visual, Serena and delivery behaviour matches the Codex hooks.',
  );
} finally {
  await rm(temp, { recursive: true, force: true });
}