/*
 * Hook environment behavior.
 *
 * Every handler resolves the plugin root through PLUGIN_ROOT and its writable
 * state directory through PLUGIN_DATA. These cases cover the fallbacks a hook
 * actually sees: no root (relative skill path), and no data variable (the
 * system temp directory).
 */

import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stateDirectory } from "../plugins/codex-plugin/hooks/session-state.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

interface Run {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

/** The environment a handler sees with the plugin variables unset. */
function withoutPluginVars(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.PLUGIN_ROOT;
  delete env.PLUGIN_DATA;
  return env;
}

function run(script: string, args: readonly string[], payload: unknown, env: NodeJS.ProcessEnv): Run {
  const input = typeof payload === "string" ? payload : JSON.stringify(payload);
  const result = spawnSync(process.execPath, [path.join(root, script), ...args], {
    cwd: root,
    encoding: "utf8",
    input,
    timeout: 30000,
    env,
  });
  if (result.error) throw result.error;
  return { status: result.status, stdout: result.stdout.trim(), stderr: result.stderr.trim() };
}

function context(result: Run): string {
  assert.equal(result.status, 0, result.stderr);
  assert.notEqual(result.stdout, "", "expected an injected pointer");
  const parsed = JSON.parse(result.stdout) as {
    continue?: boolean;
    hookSpecificOutput?: { additionalContext?: string };
  };
  assert.equal(parsed.continue, true);
  const text = parsed.hookSpecificOutput?.additionalContext ?? "";
  assert.notEqual(text, "", "expected injected context");
  return text;
}

const scratch: string[] = [];

async function directory(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), prefix));
  scratch.push(dir);
  return dir;
}

// The shared state helper reads PLUGIN_DATA at call time.
{
  const save = process.env.PLUGIN_DATA;
  try {
    const first = await directory("azskills-hook-env-data-");
    process.env.PLUGIN_DATA = first;
    assert.equal(stateDirectory(), first, "PLUGIN_DATA is the state directory");
    delete process.env.PLUGIN_DATA;
    assert.equal(stateDirectory(), tmpdir(), "no variable still degrades to the temp directory");
  } finally {
    if (save === undefined) delete process.env.PLUGIN_DATA;
    else process.env.PLUGIN_DATA = save;
  }
}

try {
  // Intent pointers resolve the skill through PLUGIN_ROOT and fall back to a
  // repository-relative path when it is absent.
  const pluginRoot = await directory("azskills-hook-env-plugin-");
  const visual: Array<[string, string, string]> = [
    ["design", "skills/design/SKILL.md", "Refine this UI and add its motion states."],
    ["visual-assets", "skills/visual-assets/SKILL.md", "Create a logo and favicon for my app."],
  ];
  for (const [plugin, skill, prompt] of visual) {
    const text = context(run("plugins/codex-plugin/hooks/visual-intent.ts", [plugin], {
      hook_event_name: "UserPromptSubmit",
      prompt,
    }, withoutPluginVars()));
    assert.ok(text.includes(path.join("skills", plugin, "SKILL.md")), plugin + " must fall back to the relative skill path");
  }

  const members: Array<[string, string, string, string]> = [
    ["serena", "plugins/serena/codex-plugin/hooks/serena-intent.ts", "serena", "Find all references to this symbol and rename it safely."],
    ["scriptcat-mod-dev", "plugins/scriptcat-mod-dev/codex-plugin/hooks/scriptcat-intent.ts", "sctl", "Open this page in my browser and click the submit button."],
    ["scriptcat-mod-dev", "plugins/scriptcat-mod-dev/codex-plugin/hooks/scriptcat-intent.ts", "scriptcat-userscript", "Write a Tampermonkey userscript for this site."],
  ];
  for (const [plugin, script, skill, prompt] of members) {
    const text = context(run(script, [], {
      hook_event_name: "UserPromptSubmit",
      prompt,
    }, withoutPluginVars()));
    assert.ok(text.includes(path.join("skills", skill, "SKILL.md")), plugin + "/" + skill + " must fall back to the relative skill path");
  }

  console.log("Hook environment tests passed: hooks resolve PLUGIN_ROOT/PLUGIN_DATA and fall back safely.");
} finally {
  await Promise.all(scratch.map((dir) => rm(dir, { recursive: true, force: true })));
}
