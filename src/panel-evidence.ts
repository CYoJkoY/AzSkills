/*
 * Records what `/azskills-bucket` actually does, against the packaged extension and
 * the real `pi install`.
 *
 * The panel is interactive, so a review cannot open it; the useful thing to keep is
 * a transcript that anyone can reproduce. This script drives the same component the
 * terminal drives — key by key — with the real Pi CLI behind the installer and a
 * throwaway `PI_CODING_AGENT_DIR`, so the machine's own Pi home is never touched.
 *
 *   node src/panel-evidence.ts <path to pi's dist/bundle/cli.js>
 *
 * The captured output lives in `docs/evidence/azskills-bucket-panel.txt`.
 */

import { spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

interface PanelRow {
  readonly id: string;
  readonly checked: boolean;
  readonly installed: boolean;
}

interface Component {
  render(width: number): string[];
  handleInput(data: string): void;
}

interface Installer {
  (spec: string, onLine: (line: string) => void): Promise<{ ok: boolean; detail: string }>;
}

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const usage = (): never => {
  console.error('usage: node src/panel-evidence.ts <path to pi dist/bundle/cli.js>');
  process.exit(2);
};

const entry = process.argv[2] ?? usage();

/** The real `pi install`, as the panel runs it: an argument array, no shell. */
const realInstaller: Installer = (spec, onLine) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, [entry, 'install', spec], {
      env: { ...process.env, PI_CODING_AGENT_DIR: process.env.PI_CODING_AGENT_DIR },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const absorb = (chunk: Buffer): void => {
      for (const line of chunk.toString().split(/\r?\n/)) {
        if (line.trim() !== '') onLine(line.trim());
      }
    };
    child.stdout.on('data', absorb);
    child.stderr.on('data', absorb);
    child.on('error', (error) => resolve({ ok: false, detail: error.message }));
    child.on('close', (code) =>
      resolve({ ok: code === 0, detail: code === 0 ? '' : 'pi install exited with ' + String(code) }),
    );
  });

const main = async (): Promise<void> => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'azskills-panel-'));
  process.env.PI_CODING_AGENT_DIR = path.join(home, '.pi', 'agent');
  const piHome = process.env.PI_CODING_AGENT_DIR;

  const extension = (await import(
    pathToFileURL(path.join(repository, 'dist', 'azskills-pi', 'extensions', 'azskills-bucket.ts')).href
  )) as { default: (api: unknown, overrides: unknown) => void };

  let component: Component | undefined;
  let finished: (() => void) | undefined;
  const done = new Promise<void>((resolve) => {
    finished = resolve;
  });
  const messages: string[] = [];
  const api = {
    registerCommand(name: string, definition: { handler: (args: string, ctx: unknown) => unknown }): void {
      assert(name === 'azskills-bucket');
      const ui = {
        notify(message: string): void {
          console.log('notify: ' + message);
        },
        custom(factory: (tui: unknown, theme: unknown, keybindings: unknown, close: () => void) => Component): Promise<void> {
          component = factory(
            { requestRender(): void {} },
            { fg: (_color: string, text: string): string => text },
            {
              // The keys the panel asks the host about, spelled the way a terminal sends
              // them, so this drives the same branches a real session does.
              matches: (data: string, action: string): boolean =>
                data ===
                ({
                  'tui.select.up': '\u001b[A',
                  'tui.select.down': '\u001b[B',
                  'tui.select.confirm': '\r',
                  'tui.select.cancel': '\u001b',
                } as Record<string, string>)[action],
            },
            () => {
              finished?.();
            },
          );
          return done;
        },
      };
      void Promise.resolve(definition.handler('', { cwd: repository, mode: 'tui', ui }));
    },
    sendMessage(message: string): void {
      messages.push(message);
    },
  };

  extension.default(api, { install: realInstaller, home });

  const screen = (): string => (component?.render(120) ?? []).join('\n');
  const press = (key: string): void => component?.handleInput(key);
  const type = (text: string): void => {
    for (const character of text) press(character);
  };
  const settle = async (): Promise<void> => {
    for (let turn = 0; turn < 400; turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (!/installing/.test(screen())) return;
    }
    throw new Error('the install never finished');
  };

  const rows = (): PanelRow[] => component?.render(120) === undefined ? [] : parseRows(screen());

  console.log('=== the panel over an empty Pi home ===');
  console.log(screen());

  console.log('\n=== typing a turns into a search instead of checking the bucket ===');
  type('a');
  press('z');
  console.log(screen().split('\n').filter((line) => line.includes('search:') || line.includes('pinned')).join('\n'));
  console.log('checked after typing az: ' + String(rows().filter((row) => row.checked).length));
  press('\u007f');
  press('\u007f');
  console.log('checked after backspacing: ' + String(rows().filter((row) => row.checked).length));

  console.log('\n=== one real pi install, from the panel ===');
  press(' ');
  press('\r');
  await settle();
  console.log(screen());

  const settings = await readFile(path.join(piHome, 'settings.json'), 'utf8');
  const installed = await readdir(path.join(piHome, 'npm', 'node_modules'));

  console.log('\n=== what the run left behind ===');
  console.log('pi home: ' + piHome);
  console.log('npm/node_modules: ' + installed.filter((name) => !name.startsWith('.')).join(', '));
  console.log('settings.json packages: ' + JSON.stringify(JSON.parse(settings).packages ?? []));
  console.log('rows parsed: ' + rows().length);
  console.log('messages sent to the model: ' + messages.length);

  press('\u001b');
  await done;
  console.log('escape closed the panel');
  await rm(home, { recursive: true, force: true });
  console.log('throwaway home removed: ' + home);
};

function assert(condition: boolean): void {
  if (!condition) throw new Error('the panel did not register /azskills-bucket');
}

/** Only the id, so a render change is caught here rather than silently ignored. */
function parseRows(text: string): PanelRow[] {
  const rows: PanelRow[] = [];
  for (const line of text.split('\n')) {
    const match = /^[> ] \[([ x])\] (\S+)/.exec(line);
    if (match === null) continue;
    rows.push({ id: match[2]!, checked: match[1] === 'x', installed: line.includes('· installed') });
  }
  return rows;
}

await main();
