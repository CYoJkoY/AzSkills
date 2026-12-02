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
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { packagePi } from './package-pi.ts';
import { WORKFLOW_FAMILIES } from './workflow-families.ts';
import { readManifests } from './bucket-audit.ts';
import { piInstaller } from './pi-extensions/azskills-bucket.ts';
import type { PiExtensionApi, PiExtensionContext } from './pi-extensions/hook-runner.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

interface Registered {
  readonly name: string;
  readonly handler: (event: unknown, context: PiExtensionContext) => unknown;
}

interface RecordedTool {
  readonly name: string;
  readonly description?: string;
  readonly promptSnippet?: string;
  readonly promptGuidelines?: readonly string[];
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
    ['azskills', 'azskills-bucket', 'delivery-loop', 'engineering', 'godot-3-dev', 'scriptcat-mod-dev'],
    'The package ships one extension per plugin that owns hooks, plus the AzSkills catalogue extension and the bucket panel',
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
    'src/bucket-panel.ts',
    'src/guards/powershell.ts',
    'src/guards/visual-intent.ts',
    'src/guards/steer.ts',
    'src/guards/scriptcat-intent.ts',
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
    'plugins/scriptcat-mod-dev/skills/scriptcat-userscript/SKILL.md',
  ]) {
    await stat(path.join(directory, 'extensions', ...file.split('/')));
  }

  // The property the shared core exists for: the extension runtime path is a
  // library call, never a subprocess and never a Codex JSON translation.
  //
  // `/azskills-bucket` is the single named exception. Pi has no API for installing a
  // package, so the panel runs `pi install` itself, which means a process and
  // `process.execPath`. The exception is written down here, the loop below asserts no
  // second module joins it, and every other module stays process-free.
  const PROCESS_ALLOWED = 'azskills-bucket.ts';
  const runtimeDirectory = path.join(directory, 'extensions', 'src', 'pi-extensions');
  const runtimeFiles = (await readdir(runtimeDirectory)).filter((name) => name.endsWith('.ts'));
  assert.equal(runtimeFiles.length >= 7, true, 'The packaged runtime carries every extension module');
  const processUsers: string[] = [];
  for (const name of runtimeFiles) {
    const source = await readFile(path.join(runtimeDirectory, name), 'utf8');
    if (source.includes('spawn(') || source.includes('child_process')) processUsers.push(name);
    if (name !== PROCESS_ALLOWED) {
      for (const forbidden of ['child_process', 'spawnSync', 'spawn(', 'execPath', 'process.stdin', 'process.stdout']) {
        assert.equal(
          source.includes(forbidden),
          false,
          'The Pi extension runtime must not use ' + forbidden + ' (' + name + ')',
        );
      }
    }
    assert.equal(
      source.includes('hookSpecificOutput'),
      false,
      'The Pi extension runtime must not speak the Codex JSON envelope (' + name + ')',
    );
  }
  assert.deepEqual(
    processUsers,
    [PROCESS_ALLOWED],
    'Only the bucket panel may start a process, and only because Pi has no install API',
  );

  // --- Registration -------------------------------------------------------

  const expected: Record<string, string[]> = {
    engineering: ['before_agent_start', 'tool_call'],
    'scriptcat-mod-dev': ['before_agent_start'],
    'godot-3-dev': ['tool_call', 'tool_result'],
    'delivery-loop': ['session_start', 'before_agent_start', 'tool_call', 'agent_before_settle'],
    azskills: ['session_start'],
  };
  const loaded = new Map<string, ReturnType<typeof fakeApi>>();
  for (const [name, events] of Object.entries(expected)) {
    const module = await load(directory, name);
    const fake = fakeApi();
    module.default(fake.api);
    assert.deepEqual([...fake.handlers.map((entry) => entry.name)].sort(), [...events].sort(), 'Registered events for ' + name);
    loaded.set(name, fake);
  }

  // --- Behaviour: the session-start bucket audit ---------------------------

  /*
   * The audit is the only thing this package says about the third-party pins, so it
   * has to say nothing when they are in place. Both answers are read from the
   * packaged manifests, which is also how the test proves the pins travelled with
   * the build.
   */
  const packagedBucket = path.join(directory, 'extensions', 'bucket');
  const pinned = readManifests(packagedBucket).manifests;
  assert.ok(pinned.length > 0, 'The package ships the bucket pins the session-start audit reads');

  const auditHome = async (label: string, declare: boolean, install: boolean): Promise<string> => {
    const home = path.join(temp, label);
    if (declare) {
      await mkdir(path.join(home, '.pi', 'agent'), { recursive: true });
      await writeFile(
        path.join(home, '.pi', 'agent', 'settings.json'),
        JSON.stringify({ packages: pinned.map((manifest) => manifest.install.spec) }),
        'utf8',
      );
    }
    if (install) {
      for (const manifest of pinned) {
        const base =
          manifest.source.type === 'npm'
            ? path.join(home, '.pi', 'agent', 'npm', 'node_modules', ...manifest.source.package.split('/'))
            : path.join(home, '.pi', 'agent', 'git', 'github.com', ...manifest.source.repository.split('/'));
        await mkdir(base, { recursive: true });
      }
    }
    return home;
  };

  const auditExtension = await load(directory, 'azskills');
  /** Run one session start against a Pi home and return the messages it sent. */
  const runAudit = async (home: string): Promise<unknown[]> => {
    const fake = fakeApi();
    (auditExtension.default as (api: unknown, overrides: unknown) => void)(fake.api, {
      bucketDir: packagedBucket,
      home,
      projectDir: path.join(temp, 'no-project'),
    });
    await settle(find(fake.handlers, 'session_start').handler({ reason: 'startup' }, context));
    return fake.messages;
  };

  assert.deepEqual(
    await runAudit(await auditHome('audit-complete', true, true)),
    [],
    'A session with every pin installed is told nothing, so a complete install stays quiet',
  );
  assert.deepEqual(
    await runAudit(await auditHome('audit-undeclared', false, true)),
    [],
    'A pin that is installed needs no notice even when no settings file declares it',
  );

  const missingMessages = (await runAudit(await auditHome('audit-missing', true, false))) as {
    customType?: string;
    content?: string;
    display?: boolean;
  }[];
  assert.equal(missingMessages.length, 1, 'A session missing pins gets exactly one notice');
  assert.equal(missingMessages[0]?.customType, 'azskills-bucket-audit', 'The notice is a message the session can render');
  assert.equal(missingMessages[0]?.display, true, 'The notice is shown to the user instead of hidden model context');
  const notice = String(missingMessages[0]?.content ?? '');
  assert.match(notice, /AzSkills bucket: \d+ of \d+ pinned third-party Pi packages are not installed/, 'The notice counts the gap');
  assert.match(notice, /Run \/azskills-bucket\./, 'The notice names the command that closes the gap');
  assert.equal(
    notice.includes('\n'),
    false,
    'The notice is one line: the panel, not the first turn, carries the per-package detail',
  );
  assert.equal(
    notice.includes('pi install '),
    false,
    'The startup notice no longer pastes install commands for the user to copy',
  );

  // --- Behaviour: /azskills-bucket installs pins from a terminal panel ----

  /*
   * The panel is the one extension with a process behind it, so what a test can
   * check is the part that decides: which rows it shows, what a key does, which
   * specs walk out to `pi install`, and what the screen says afterwards. The
   * installer is injected here, and the real one is never started.
   */
  const panelExtension = await load(directory, 'azskills-bucket');
  const keymap: Record<string, string> = {
    'tui.select.up': '\u001b[A',
    'tui.select.down': '\u001b[B',
    'tui.select.confirm': '\r',
    'tui.select.cancel': '\u001b',
  };
  /** Let the queued install promises run, without depending on real time. */
  const flush = async (): Promise<void> => {
    for (let index = 0; index < 8; index += 1) await new Promise((resolve) => setTimeout(resolve, 0));
  };

  interface Panel {
    readonly notify: string[];
    readonly installs: string[];
    readonly messages: unknown[];
    readonly closed: { value: boolean };
    render(): string;
    type(text: string): void;
    press(key: string): void;
    close(): Promise<void>;
  }

  const openPanel = (options: { home: string; mode?: string; failSpecs?: string[] }): Panel => {
    const notify: string[] = [];
    const installs: string[] = [];
    const closed = { value: false };
    let finish: (() => void) | undefined;
    const finished = new Promise<void>((resolve) => {
      finish = resolve;
    });
    let component: { render(width: number): string[]; handleInput(data: string): void } | undefined;
    const ui = {
      notify(message: string): void {
        notify.push(message);
      },
      custom(
        factory: (
          tui: unknown,
          theme: unknown,
          keybindings: unknown,
          done: () => void,
        ) => { render(width: number): string[]; handleInput(data: string): void },
      ): Promise<void> {
        component = factory(
          { requestRender(): void {} },
          { fg: (_color: string, text: string): string => text },
          { matches: (data: string, action: string): boolean => keymap[action] === data },
          () => {
            closed.value = true;
            finish?.();
          },
        );
        return finished;
      },
    };
    const fake = fakeApi();
    (panelExtension.default as (api: unknown, overrides: unknown) => void)(fake.api, {
      bucketDir: packagedBucket,
      home: options.home,
      install: async (spec: string, onLine: (line: string) => void) => {
        installs.push(spec);
        onLine('fetched ' + spec);
        const failed = (options.failSpecs ?? []).includes(spec);
        if (!failed) {
          // `pi install` writes the package into the Pi home, and the panel refreshes
          // from that directory. The fake writes it too, so the greying is real.
          const manifest = pinned.find((entry) => entry.install.spec === spec)!;
          const base =
            manifest.source.type === 'npm'
              ? path.join(options.home, '.pi', 'agent', 'npm', 'node_modules', ...manifest.source.package.split('/'))
              : path.join(options.home, '.pi', 'agent', 'git', 'github.com', ...manifest.source.repository.split('/'));
          await mkdir(base, { recursive: true });
        }
        return { ok: !failed, detail: failed ? 'registry said no' : '' };
      },
    });
    const command = fake.commands.find((entry) => entry.name === 'azskills-bucket');
    assert.ok(command, 'The panel extension registers the /azskills-bucket command');
    const handler = command.handler as (args: string, ctx: unknown) => unknown;
    const running = Promise.resolve(handler('', { cwd: temp, mode: options.mode ?? 'tui', ui }));
    return {
      notify,
      installs,
      messages: fake.messages,
      closed,
      render: (): string => (component?.render(100) ?? []).join('\n'),
      type: (text: string): void => {
        for (const char of text) component?.handleInput(char);
      },
      press: (key: string): void => {
        component?.handleInput(key);
      },
      close: async (): Promise<void> => {
        await running;
      },
    };
  };

  const headless = openPanel({ home: path.join(temp, 'panel-headless'), mode: 'print' });
  await headless.close();
  assert.equal(headless.notify.length, 1, 'Without a terminal the command says one thing and returns');
  assert.match(String(headless.notify[0]), /interactive/, 'The message says the panel needs an interactive session');
  assert.equal(headless.closed.value, false, 'No panel is drawn where there is no terminal for it');

  const emptyHome = await auditHome('panel-empty', false, false);
  const panel = openPanel({ home: emptyHome });
  const firstScreen = panel.render();
  for (const manifest of pinned) {
    assert.ok(
      firstScreen.includes(manifest.displayName),
      'The panel lists every pin by name: ' + manifest.displayName,
    );
  }
  // Five of the nine display names differ from the id the manifest, the settings file
  // and `pi remove` all use, so the row has to carry both.
  for (const manifest of pinned) {
    assert.ok(
      firstScreen.includes(manifest.id),
      'The panel names every pin by its manifest id: ' + manifest.id,
    );
  }
  assert.match(firstScreen, /\[context\] npm · missing/, 'A row shows its category, its source type and its state');
  assert.equal(
    firstScreen.includes('· installed'),
    false,
    'Nothing reads as installed in an empty Pi home',
  );
  assert.match(firstScreen, /\[All \d+\]/, 'The All tab is selected first and counts the bucket');

  // `a` is select-all, and it is also a letter a search may begin with. The first
  // keystroke must not silently check the bucket, or an Enter would install all of it.
  panel.press('a');
  assert.match(panel.render(), /9 checked/, 'A bare a still checks every row the filter shows');
  panel.press('z');
  const typedA = panel.render();
  assert.match(typedA, /search: az/, 'Typing after a turns the a into the first letter of the search');
  assert.equal(/\d+ checked/.test(typedA), false, 'The provisional select-all is undone, so nothing is checked');
  panel.press('\u007f');
  panel.press('\u007f');
  assert.ok(panel.render().includes('context-mode'), 'Backspacing past the search restores the whole bucket');

  panel.type('serena');
  assert.ok(panel.render().includes('pi-serena'), 'Typing filters the list as the characters arrive');
  assert.equal(panel.render().includes('context-mode'), false, 'A filtered row leaves the screen');
  panel.press('\u007f');
  assert.ok(panel.render().includes('pi-serena'), 'Backspace removes one character, not the whole search');
  for (let index = 0; index < 6; index += 1) panel.press('\u007f');
  assert.ok(panel.render().includes('context-mode'), 'Backspacing past the search restores the bucket');

  panel.type('web');
  panel.press('\u001b');
  assert.equal(panel.closed.value, false, 'Escape with a search clears the search before it closes');
  assert.ok(panel.render().includes('context-mode'), 'Clearing the search brings the bucket back');

  panel.press('\t');
  assert.equal(panel.render().includes('[All '), false, 'Tab moves to the next category');
  panel.press('\u001b[Z');
  assert.ok(panel.render().includes('[All '), 'Shift+Tab comes back to All');

  // A digit selects a tab by position, and position one is All.
  panel.press('3');
  const thirdTabLine = panel.render().split('\n')[2] ?? '';
  assert.equal(/^\[All/.test(thirdTabLine.trim()), false, 'A digit selects a category, not All');
  assert.match(thirdTabLine, /\[[^\]]+ \d+\]/, 'A digit marks the tab at that position as current');
  panel.press('1');
  assert.ok(panel.render().includes('[All '), 'One returns to the All tab');

  panel.press(' ');
  assert.match(panel.render(), /1 checked/, 'Space checks the row under the cursor');
  panel.press('\t');
  assert.match(panel.render(), /1 checked/, 'A check survives a category change');
  panel.press('\u001b[Z');
  panel.press(' ');
  assert.equal(panel.render().includes('checked'), false, 'Space again unchecks it');

  panel.press('\r');
  await flush();
  assert.deepEqual(panel.installs, [], 'Enter with nothing checked installs nothing');
  assert.match(panel.render(), /Nothing is checked/, 'Enter with nothing checked says so instead of doing nothing');

  panel.press(' ');
  panel.press('\u001b[B');
  panel.press('\u001b[B');
  panel.press(' ');
  panel.press('\r');
  await flush();
  assert.deepEqual(
    panel.installs,
    [pinned[0]!.install.spec, pinned[2]!.install.spec],
    'The checked specs reach pi install in bucket order, exactly as the manifests pin them',
  );
  assert.ok(panel.render().includes('ok    ' + pinned[0]!.id), 'A successful install is reported by name');
  assert.match(panel.render(), /\[context\] npm · installed/, 'An installed pin keeps its source type and is marked installed');
  assert.equal(/\d+ checked/.test(panel.render()), false, 'The install clears the checks it acted on');
  assert.deepEqual(
    panel.messages,
    [],
    'The panel and its installs send nothing to the model, so a session spends no tokens on either',
  );

  const failing = openPanel({ home: await auditHome('panel-failing', false, false), failSpecs: [pinned[1]!.install.spec] });
  failing.press('a');
  assert.match(failing.render(), /9 checked/, 'The a key checks every row the filter shows');
  failing.press('\r');
  await flush();
  assert.equal(failing.installs.length, pinned.length, 'One failure does not stop the remaining installs');
  assert.ok(failing.render().includes('ok    ' + pinned[0]!.id), 'The installs after the failure still report');
  assert.ok(
    failing.render().includes('fail  ' + pinned[1]!.id + ': registry said no'),
    'A failed install names the pin and keeps the reason',
  );

  const completeHome = await auditHome('panel-complete', true, true);
  const complete = openPanel({ home: completeHome });
  assert.match(complete.render(), /Every pin in this tab is installed/, 'A finished bucket says there is nothing to do');
  complete.press('a');
  await flush();
  complete.press('\r');
  await flush();
  assert.deepEqual(complete.installs, [], 'Select-all on a fully installed bucket selects nothing');
  complete.press('\u001b');
  assert.equal(complete.closed.value, true, 'Escape with no search closes the panel');
  await complete.close();

  /*
   * The one command the panel composes is `pi install <spec>`. It is checked against a
   * stand-in Pi CLI, because the property that matters is the argument array: the
   * install re-enters the same interpreter, and a pinned spec is never handed to a
   * shell.
   */
  const recorded = path.join(temp, 'pi-args.json');
  const standIn = path.join(temp, 'stand-in-pi.mjs');
  await writeFile(
    standIn,
    [
      'import { writeFileSync } from "node:fs";',
      'const args = process.argv.slice(2);',
      'writeFileSync(' + JSON.stringify(recorded) + ', JSON.stringify(args));',
      'if (String(args[1]).includes("bad")) {',
      '  console.error("no such version");',
      '  process.exit(1);',
      '}',
      'console.log("added " + args[1]);',
    ].join('\n'),
    'utf8',
  );
  const runner = piInstaller({ entry: standIn });
  const seen: string[] = [];
  const installedOneSpec = await runner(pinned[0]!.install.spec, (line) => seen.push(line));
  assert.equal(installedOneSpec.ok, true, 'A zero exit is a successful install');
  assert.deepEqual(
    JSON.parse(await readFile(recorded, 'utf8')),
    ['install', pinned[0]!.install.spec],
    'The installer passes install and the pinned spec as separate arguments, with no shell between them',
  );
  assert.ok(
    seen.includes('added ' + pinned[0]!.install.spec),
    'The installer streams the output it receives while the install runs',
  );
  const rejected = await runner('npm:bad@1.0.0', () => {});
  assert.equal(rejected.ok, false, 'A non-zero exit is a failed install');
  assert.match(rejected.detail, /no such version/, 'The failure keeps the last line the installer printed');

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

  const scriptcat = loaded.get('scriptcat-mod-dev') as ReturnType<typeof fakeApi>;
  const scriptcatPointer = find(scriptcat.handlers, 'before_agent_start').handler as (event: unknown, ctx: PiExtensionContext) => unknown;
  const scriptcatText = String(
    ((await settle(scriptcatPointer({ messageType: 'user', prompt: 'Write a userscript that hides the cookie banner on this site' }, context))) as
      | { message?: { content?: string } }
      | undefined)?.message?.content ?? '',
  );
  assert.match(scriptcatText, /plugin="scriptcat-mod-dev"/, 'A userscript prompt gets the ScriptCat pointer');
  assert.equal(await isFile(namedSkill(scriptcatText)), true, 'The ScriptCat pointer names the skill file shipped beside its hook');
  assert.equal(
    scriptcat.handlers.some((entry) => entry.name === 'tool_call'),
    false,
    'The retired sctl MCP guard no longer installs a tool_call handler',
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
  assert.deepEqual(
    azskills.handlers.map((entry) => entry.name),
    ['session_start'],
    'The catalogue extension owns the bucket audit and nothing else at session start',
  );
  const tool = azskills.tools[0];
  assert.equal(azskills.tools.length, 3, 'The catalogue extension registers routing, the skill list and the workflow loader');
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
  // plugins that own no skill module — otherwise a ScriptCat request has no target.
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
  for (const name of ['scriptcat-userscript', 'godot-3-dev']) {
    assert.match(listText, new RegExp('^- ' + name + ' ', 'm'), 'The skill list carries the standalone skill: ' + name);
    assert.equal(
      await isFile(path.join(directory, 'skills', name, 'SKILL.md')),
      true,
      'The listed standalone skill is really in the package: ' + name,
    );
  }
  const filtered = (await settle(listTool?.execute('call-4', { filter: 'scriptcat' }))) as {
    content?: readonly { text?: string }[];
    details?: { matched?: number };
  };
  assert.equal((filtered.details?.matched ?? 0) >= 1, true, 'A filter narrows the skill list');
  assert.match(
    (filtered.content ?? []).map((part) => String(part.text ?? '')).join('\n'),
    /scriptcat-userscript/,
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

  // The third tool is the one that makes the catalogue usable without a second step:
  // it routes the task and hands back the workflow's own text, so ordinary work can
  // start from AzSkills instead of from the model's memory of it.
  const applyTool = azskills.tools[2];
  assert.equal(applyTool?.name, 'azskills_apply', 'The third tool loads the workflow that fits a task');
  assert.equal(
    typeof applyTool?.promptSnippet === 'string' && applyTool.promptSnippet.length > 20,
    true,
    'Every catalogue tool opts into the system prompt tools section, so the model can find it unprompted',
  );
  for (const definition of azskills.tools) {
    assert.equal(
      typeof definition?.promptSnippet === 'string' && definition.promptSnippet.length > 20,
      true,
      'A tool the model must reach for on its own carries a tools-section line: ' + String(definition?.name),
    );
    const guidelines = definition?.promptGuidelines ?? [];
    assert.equal(guidelines.length > 0, true, 'A tool the model must reach for on its own carries rules: ' + String(definition?.name));
    // Pi appends these bullets flat into the rules section with no tool prefix, so a
    // bullet that does not name its own tool is unusable.
    for (const guideline of guidelines) {
      assert.match(
        guideline,
        new RegExp(String(definition?.name)),
        'Every guideline names the tool it refers to: ' + String(definition?.name),
      );
    }
  }

  const applied = (await settle(applyTool?.execute('call-6', { request: 'write a README for this repository' }))) as {
    content?: readonly { text?: string }[];
    details?: { loaded?: string | null; file?: string; chars?: number };
  };
  const appliedText = (applied.content ?? []).map((part) => String(part.text ?? '')).join('\n');
  assert.equal(applied.details?.loaded, 'document-writing', 'The loader routes a documentation task to the document-writing workflow');
  assert.equal(
    applied.details?.file,
    'skills/modules/document-writing.md',
    'The loader reads the workflow contract, not the plugin index that points at it',
  );
  const writingBody = await readFile(path.join(directory, 'skills', 'modules', 'document-writing.md'), 'utf8');
  assert.equal(applied.details?.chars, writingBody.length, 'The loader read the packaged workflow, not a copy of it');
  assert.equal(
    appliedText.includes(writingBody.slice(0, 120)),
    true,
    'The tool result carries the workflow text itself, so the next step is the work',
  );
  assert.equal(
    appliedText.includes('do not answer from this index alone'),
    false,
    'The loader does not hand back the plugin index that tells the agent to open something else',
  );

  const named = (await settle(applyTool?.execute('call-7', { request: 'godot 3' }))) as {
    content?: readonly { text?: string }[];
    details?: { loaded?: string | null; file?: string };
  };
  assert.equal(named.details?.loaded, 'godot-3-dev', 'Naming a workflow opens that workflow');
  assert.equal(
    named.details?.file,
    'skills/godot-3-dev/SKILL.md',
    'A standalone skill resolves to its own SKILL.md',
  );
  assert.match(
    (named.content ?? []).map((part) => String(part.text ?? '')).join('\n'),
    /GDScript|Godot 3/,
    'A named workflow arrives with its own content',
  );

  const noWorkflow = (await settle(applyTool?.execute('call-8', { request: 'zzzz unknown capability' }))) as {
    content?: readonly { text?: string }[];
    details?: { loaded?: string | null; matched?: number };
  };
  assert.equal(noWorkflow.details?.loaded, null, 'An unmatched task loads no workflow');
  assert.match(
    (noWorkflow.content ?? []).map((part) => String(part.text ?? '')).join('\n'),
    /No workflow was loaded[\s\S]*azskills_skills/,
    'An unmatched task says so and points at the skill list instead of guessing',
  );
  const emptyRequest = (await settle(applyTool?.execute('call-9', { request: '   ' }))) as {
    content?: readonly { text?: string }[];
  };
  assert.match(
    (emptyRequest.content ?? []).map((part) => String(part.text ?? '')).join('\n'),
    /Pass the task/,
    'An empty request asks for the task instead of failing',
  );

  // A weak match is reported, never obeyed: the model follows whatever it is handed.
  const weak = (await settle(applyTool?.execute('call-10', { request: 'chrome extension with manifest v3' }))) as {
    content?: readonly { text?: string }[];
    details?: { loaded?: string | null; score?: number };
  };
  assert.equal(weak.details?.loaded, null, 'A request no workflow covers loads no workflow');
  const weakText = (weak.content ?? []).map((part) => String(part.text ?? '')).join('\n');
  assert.match(
    weakText,
    /No workflow was loaded[\s\S]*Candidates:/,
    'A weak match names the candidates instead of answering with a contract',
  );
  assert.match(
    weakText,
    /scored 2[\s\S]*needs 6/,
    'A weak match reports its own score and the floor, so the refusal is visible rather than silent',
  );
  assert.equal(
    weakText.includes('GDScript'),
    false,
    'A Chrome extension request no longer receives the Godot contract that outscored it',
  );

  const ordinaryBugFix = (await settle(applyTool?.execute('call-11', { request: 'fix a bug in a Python script' }))) as {
    details?: { loaded?: string | null; score?: number };
  };
  assert.equal(
    ordinaryBugFix.details?.loaded,
    null,
    'An ordinary bug fix loads no workflow, even though the word script scored 5',
  );

  const byName = (await settle(applyTool?.execute('call-12', { workflow: 'godot-3-dev' }))) as {
    details?: { loaded?: string | null; file?: string };
  };
  assert.equal(
    byName.details?.loaded,
    'godot-3-dev',
    'A named workflow loads without routing, so a vague request still has a way forward',
  );
  assert.equal(
    byName.details?.file,
    'skills/godot-3-dev/SKILL.md',
    'A named workflow resolves to the file routing would have picked',
  );

  const unknownName = (await settle(applyTool?.execute('call-13', { workflow: 'no-such-workflow' }))) as {
    content?: readonly { text?: string }[];
    details?: { loaded?: string | null };
  };
  assert.equal(unknownName.details?.loaded, null, 'An unknown workflow name loads nothing');
  assert.match(
    (unknownName.content ?? []).map((part) => String(part.text ?? '')).join('\n'),
    /No AzSkills workflow is named[\s\S]*azskills_skills/,
    'An unknown workflow name says so and points at the names that exist',
  );

  const applyGuidelines = (applyTool?.promptGuidelines ?? []).join(' ');
  assert.equal(
    /chrome/i.test(applyGuidelines),
    false,
    'The guidelines name no task family the catalogue does not ship',
  );
  // The sentence is built from the family table, so a promised family is a loaded
  // family: drive every row through the tool itself.
  for (const family of WORKFLOW_FAMILIES) {
    const loaded = (await settle(applyTool?.execute('family-' + family.module, { request: family.request }))) as {
      details?: { loaded?: string | null };
    };
    assert.equal(
      loaded.details?.loaded,
      family.module,
      'The guideline promises ' + family.label + ', so its own request must load that workflow',
    );
    assert.equal(
      applyGuidelines.includes(family.label),
      true,
      'The guidelines name ' + family.label + ' because the table proves it loads',
    );
  }

  console.log(
    'Pi extension tests passed: 6 extensions ship in the package, every shared core is in the closure, no extension spawns a process except the bucket panel that must call pi install, each registers its events, the PowerShell, ScriptCat, visual and delivery behaviour matches the Codex hooks, the azskills_route and azskills_skills tools plus the /azskills command answer from the packaged catalogue, azskills_apply loads the workflow contract itself in one call, names the tasks that should trigger it, refuses to hand over a contract below the measured confidence floor, and loads a named workflow on request, ' +
      'the session-start bucket audit reports a gap on one line and stays silent when every pin is installed, and the /azskills-bucket panel filters, multi-selects, installs the pinned specs and greys out what it installed.',
  );
} finally {
  await rm(temp, { recursive: true, force: true });
}