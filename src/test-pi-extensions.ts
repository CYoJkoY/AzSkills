/*
 * Pi extension tests: every extension registers the lifecycle events its plugin
 * needs, and the behaviour behind those events is the behaviour the Codex hook
 * already has, because both call the same function in `src/guards/`.
 *
 * The tests build a real Pi package and load the extension from it, so they also
 * prove that the packaged `extensions/` closure is complete: every shared core,
 * every import it makes, and every skill path pointer it names resolves in the
 * shipped directory. No `pi` executable is required.
 *
 * The first block asserts the property that makes the two hosts one implementation:
 * nothing on the extension runtime path spawns a process or speaks the Codex JSON
 * envelope.
 */

import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { packagePi } from './package-pi.ts';
import type { PiExtensionApi, PiExtensionContext } from './pi-extensions/hook-runner.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

interface Registered {
  readonly name: string;
  readonly handler: (event: unknown, context: PiExtensionContext) => unknown;
}

interface RecordedTool {
  readonly name: string;
  readonly description?: string;
  readonly execute: (id: string, params: Record<string, unknown>) => unknown;
}

interface RecordedCommand {
  readonly name: string;
  readonly description?: string;
  readonly handler: (args: string, context: unknown) => unknown;
}

/** Minimal stand-in for the Pi extension API: records handlers, messages, tools, commands. */
function fakeApi(): {
  api: PiExtensionApi;
  handlers: Registered[];
  messages: unknown[];
  tools: RecordedTool[];
  commands: RecordedCommand[];
} {
  const handlers: Registered[] = [];
  const messages: unknown[] = [];
  const tools: RecordedTool[] = [];
  const commands: RecordedCommand[] = [];
  const api: PiExtensionApi = {
    on(name, handler) {
      handlers.push({ name, handler: handler as Registered['handler'] });
    },
    sendMessage(message) {
      messages.push(message);
    },
    registerTool(definition) {
      tools.push(definition as unknown as RecordedTool);
    },
    registerCommand(name, definition) {
      commands.push({ name, ...definition } as unknown as RecordedCommand);
    },
  };
  return { api, handlers, messages, tools, commands };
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

/** A handler may answer directly or through a promise; both are Pi-legal. */
const settle = async (value: unknown): Promise<unknown> => await Promise.resolve(value);

/** The skill file a pointer string tells the agent to open. */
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
    ['azskills', 'delivery-loop', 'engineering', 'godot-3-dev', 'scriptcat-mod-dev', 'serena'],
    'The package ships one extension per plugin that owns hooks, plus the AzSkills catalogue extension',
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

  // --- The shared core, not a copy of the hooks ---------------------------

  // Every rule the extensions apply ships as a core they import directly. A missing
  // entry breaks the package silently, so each is named here.
  for (const file of [
    'src/runtime.ts',
    'src/types.ts',
    'src/pi-extensions/hook-runner.ts',
    'src/routing-index.ts',
    'skills.json',
    'tools/catalog/plugins.json',
    'src/guards/powershell.ts',
    'src/guards/visual-intent.ts',
    'src/guards/steer.ts',
    'src/guards/serena-intent.ts',
    'src/guards/scriptcat-intent.ts',
    'src/guards/scriptcat-guard.ts',
    'src/guards/godot3-guard.ts',
    'src/guards/delivery-guard.ts',
    'src/guards/delivery-prompt.ts',
    'src/guards/delivery-session.ts',
    'src/guards/delivery-stop.ts',
    'plugins/codex-plugin/hooks/guard.ts',
    'plugins/codex-plugin/hooks/loop-guard.ts',
    'plugins/codex-plugin/hooks/session-state.ts',
    'plugins/codex-plugin/hooks/goal-allowlist.ts',
    'plugins/codex-plugin/hooks/output-hygiene.ts',
    'plugins/codex-plugin/taste/hooks/local-tools.ts',
    'plugins/delivery-loop/scripts/continuity.ts',
    'plugins/delivery-loop/scripts/next-action.ts',
    'plugins/delivery-loop/scripts/goal.ts',
    'plugins/delivery-loop/scripts/state.ts',
    'plugins/godot-3-dev/scripts/check-godot-3x.ts',
    'plugins/godot-3-dev/scripts/godot3-lexical.ts',
    'plugins/serena/skills/serena/SKILL.md',
    'plugins/scriptcat-mod-dev/skills/sctl/SKILL.md',
  ]) {
    await stat(path.join(directory, 'extensions', ...file.split('/')));
  }

  // The property the shared core exists for: the extension runtime path is a
  // library call, never a subprocess and never a Codex JSON translation.
  const runtimeDirectory = path.join(directory, 'extensions', 'src', 'pi-extensions');
  const runtimeFiles = (await readdir(runtimeDirectory)).filter((name) => name.endsWith('.ts'));
  assert.equal(runtimeFiles.length >= 6, true, 'The packaged runtime carries every extension module');
  for (const name of runtimeFiles) {
    const source = await readFile(path.join(runtimeDirectory, name), 'utf8');
    for (const forbidden of ['child_process', 'spawnSync', 'spawn(', 'execPath', 'process.stdin', 'process.stdout']) {
      assert.equal(
        source.includes(forbidden),
        false,
        'The Pi extension runtime must not use ' + forbidden + ' (' + name + ')',
      );
    }
    assert.equal(
      source.includes('hookSpecificOutput'),
      false,
      'The Pi extension runtime must not speak the Codex JSON envelope (' + name + ')',
    );
  }

  // --- Registration -------------------------------------------------------

  const expected: Record<string, string[]> = {
    engineering: ['before_agent_start', 'tool_call'],
    serena: ['before_agent_start'],
    'scriptcat-mod-dev': ['before_agent_start', 'tool_call'],
    'godot-3-dev': ['tool_call', 'tool_result'],
    'delivery-loop': ['session_start', 'before_agent_start', 'tool_call', 'agent_before_settle'],
    azskills: [],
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
    await settle(engineeringCall({ toolName: 'bash', input: { command: 'powershell.exe -NoProfile -Command "Get-ChildItem"' } }, context)),
  );
  assert.equal(denied?.block, true, 'The PowerShell 7 guard blocks Windows PowerShell 5.1');
  assert.match(String(denied?.reason), /PowerShell 7/, 'The block explains the PowerShell 7 rule');
  assert.equal(
    block(await settle(engineeringCall({ toolName: 'bash', input: { command: 'pwsh -NoLogo -NoProfile -Command "Get-ChildItem"' } }, context))),
    null,
    'A PowerShell 7 command is allowed',
  );

  const engineeringPrompt = find(engineering.handlers, 'before_agent_start').handler as (
    event: unknown,
    ctx: PiExtensionContext,
  ) => unknown;
  const pointer = (await settle(
    engineeringPrompt(
      { messageType: 'user', prompt: 'Please design the interface and the design tokens for this dashboard' },
      context,
    ),
  )) as { message?: { content?: string } } | undefined;
  assert.match(String(pointer?.message?.content ?? ''), /<azskills-visual-pointer plugin="design">/, 'A design prompt gets the visual pointer');
  assert.equal(
    await isFile(namedSkill(String(pointer?.message?.content ?? ''))),
    true,
    'The visual pointer names a skill file the package actually carries',
  );
  const unrelated = (await settle(engineeringPrompt({ messageType: 'user', prompt: 'Run the unit tests' }, context))) as
    | { message?: { content?: string } }
    | undefined;
  const unrelatedText = String(unrelated?.message?.content ?? '');
  assert.equal(unrelatedText.includes('azskills-visual-pointer'), false, 'An unrelated prompt gets no visual pointer');
  assert.match(unrelatedText, /gpt-with-taste-user-steer/, 'The taste steering recipe rides on every prompt, as it does in Codex');
  assert.match(unrelatedText, /Reconnect this input/, 'The steering recipe arrives with its body, not an empty wrapper');

  const serena = loaded.get('serena') as ReturnType<typeof fakeApi>;
  const serenaPrompt = find(serena.handlers, 'before_agent_start').handler as (event: unknown, ctx: PiExtensionContext) => unknown;
  const serenaPointer = (await settle(
    serenaPrompt({ messageType: 'user', prompt: 'Find all references to the parseConfig symbol and show the call chain' }, context),
  )) as { message?: { content?: string } } | undefined;
  assert.match(String(serenaPointer?.message?.content ?? ''), /plugin="serena"/, 'A code-intelligence prompt gets the Serena pointer');
  assert.equal(
    await isFile(namedSkill(String(serenaPointer?.message?.content ?? ''))),
    true,
    'The Serena pointer names the skill file shipped beside its hook',
  );

  const scriptcat = loaded.get('scriptcat-mod-dev') as ReturnType<typeof fakeApi>;
  const scriptcatPointer = find(scriptcat.handlers, 'before_agent_start').handler as (event: unknown, ctx: PiExtensionContext) => unknown;
  const scriptcatText = String(
    ((await settle(scriptcatPointer({ messageType: 'user', prompt: 'Use sctl to click the login button in the browser tab' }, context))) as
      | { message?: { content?: string } }
      | undefined)?.message?.content ?? '',
  );
  assert.match(scriptcatText, /plugin="scriptcat-mod-dev"/, 'A browser prompt gets the ScriptCat pointer');
  assert.equal(await isFile(namedSkill(scriptcatText)), true, 'The ScriptCat pointer names the skill file shipped beside its hook');
  const scriptcatCall = find(scriptcat.handlers, 'tool_call').handler as (event: unknown, ctx: PiExtensionContext) => unknown;
  const destructive = block(
    await settle(scriptcatCall({ toolName: 'mcp__scriptcat__cookies', input: { action: 'rm', confirm: false } }, context)),
  );
  assert.equal(destructive?.block, true, 'A destructive ScriptCat call without confirm is blocked');
  assert.match(String(destructive?.reason), /confirm/, 'The block names the confirm requirement');
  assert.equal(
    block(await settle(scriptcatCall({ toolName: 'mcp__scriptcat__cookies', input: { action: 'get' } }, context))),
    null,
    'A read-only ScriptCat call is allowed',
  );

  const godot = loaded.get('godot-3-dev') as ReturnType<typeof fakeApi>;
  const godotPrompt = find(godot.handlers, 'tool_call').handler as (event: unknown, ctx: PiExtensionContext) => unknown;
  const godotAnswer = block(
    await settle(godotPrompt({ toolName: 'write', input: { path: 'scenes/player.gd', content: 'extends KinematicBody2D\n' } }, context)),
  );
  assert.equal(godotAnswer === null || godotAnswer.block === true, true, 'The Godot guard answers a Godot write without crashing');

  const delivery = loaded.get('delivery-loop') as ReturnType<typeof fakeApi>;
  const deliveryPrompt = find(delivery.handlers, 'before_agent_start').handler as (event: unknown, ctx: PiExtensionContext) => unknown;
  const hygiene = (await settle(
    deliveryPrompt({ messageType: 'user', prompt: 'Implement the issue and open a pull request' }, context),
  )) as { message?: { content?: string } } | undefined;
  assert.match(String(hygiene?.message?.content ?? ''), /output/i, 'The delivery prompt injects the output-hygiene rule');

  // --- Pi-native capabilities: the AzSkills catalogue extension -----------

  const azskills = loaded.get('azskills') as ReturnType<typeof fakeApi>;
  assert.deepEqual(azskills.handlers, [], 'The catalogue extension registers no lifecycle events');
  const tool = azskills.tools[0];
  assert.equal(azskills.tools.length, 2, 'The catalogue extension registers the routing tool and the skill list');
  assert.equal(tool?.name, 'azskills_route', 'The first tool is the documented routing entry point');
  assert.equal((tool?.description ?? '').length > 20, true, 'The tool carries a description the model can act on');
  const command = azskills.commands[0];
  assert.equal(azskills.commands.length, 1, 'The catalogue extension registers one slash command');
  assert.equal(command?.name, 'azskills', 'The slash command is /azskills');

  const answered = (await settle(tool?.execute('call-1', { request: 'design a dark mode settings screen with accessible contrast', limit: 2 }))) as {
    content?: readonly { type?: string; text?: string }[];
    details?: { indexed?: boolean };
  };
  assert.equal(answered?.details?.indexed, true, 'The tool reads the packaged catalogue');
  const answerText = (answered.content ?? []).map((part) => String(part.text ?? '')).join('\n');
  assert.match(answerText, /design-system/, 'The tool routes a design request to its module');
  assert.equal(
    await isFile(path.join(directory, ...namedSkill(answerText).split('/'))),
    true,
    'The tool names a skill file the package actually carries',
  );
  // An unknown request must say so rather than invent a module.
  const unknown = (await settle(tool?.execute('call-2', { request: 'zzzz unknown capability' }))) as {
    content?: readonly { text?: string }[];
  };
  assert.match(
    (unknown.content ?? []).map((part) => String(part.text ?? '')).join('\n'),
    /No AzSkills module matched/,
    'The tool reports an unmatched request plainly',
  );

  // The command answers without arguments with the catalogue, and with a request
  // with the same route the tool returns.
  await settle(command?.handler('', { ui: { notify: () => undefined } }));
  const listing = azskills.messages.at(-1) as { content?: string } | undefined;
  assert.match(String(listing?.content ?? ''), /AzSkills modules \(\d+\)/, 'The bare /azskills command lists the catalogue');
  await settle(command?.handler('design a dark mode settings screen', { ui: {} }));
  const routed = azskills.messages.at(-1) as { content?: string } | undefined;
  assert.match(String(routed?.content ?? ''), /design-system/, 'The /azskills command routes a request');

  // The second tool answers from the same index, and it must see the standalone
  // plugins that own no skill module — otherwise a Serena request has no target.
  const listTool = azskills.tools[1];
  assert.equal(listTool?.name, 'azskills_skills', 'The second tool lists the shipped skills');
  assert.equal((listTool?.description ?? '').length > 20, true, 'The skill list carries a description the model can act on');
  const listedSkills = (await settle(listTool?.execute('call-3', {}))) as {
    content?: readonly { text?: string }[];
    details?: { total?: number; indexed?: boolean };
  };
  assert.equal(listedSkills?.details?.indexed, true, 'The skill list reads the packaged catalogue');
  const listText = (listedSkills.content ?? []).map((part) => String(part.text ?? '')).join('\n');
  assert.match(listText, /AzSkills skills \(\d+ of \d+\)/, 'The skill list names how many skills it returned');
  for (const name of ['serena', 'sctl', 'godot-3-dev']) {
    assert.match(listText, new RegExp('^- ' + name + ' ', 'm'), 'The skill list carries the standalone skill: ' + name);
    assert.equal(
      await isFile(path.join(directory, 'skills', name, 'SKILL.md')),
      true,
      'The listed standalone skill is really in the package: ' + name,
    );
  }
  const filtered = (await settle(listTool?.execute('call-4', { filter: 'serena' }))) as {
    content?: readonly { text?: string }[];
    details?: { matched?: number };
  };
  assert.equal((filtered.details?.matched ?? 0) >= 1, true, 'A filter narrows the skill list');
  assert.match(
    (filtered.content ?? []).map((part) => String(part.text ?? '')).join('\n'),
    /serena/,
    'The filtered list keeps the requested skill',
  );
  const emptyFilter = (await settle(listTool?.execute('call-5', { filter: 'zzzz no such skill' }))) as {
    content?: readonly { text?: string }[];
  };
  assert.match(
    (emptyFilter.content ?? []).map((part) => String(part.text ?? '')).join('\n'),
    /No shipped AzSkills skill matches/,
    'An empty filter result is reported plainly',
  );

  console.log(
    'Pi extension tests passed: 6 extensions ship in the package, every shared core is in the closure, no extension spawns a process or speaks the Codex JSON envelope, each registers its events, the PowerShell, ScriptCat, visual, Serena and delivery behaviour matches the Codex hooks, and the azskills_route and azskills_skills tools plus the /azskills command answer from the packaged catalogue.',
  );
} finally {
  await rm(temp, { recursive: true, force: true });
}