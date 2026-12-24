import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { blobId, changes, inventory, policies, verifyPayload } from "./sync-codex-upstreams.ts";
import type { Snapshot } from "./sync-codex-upstreams.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const plugin = (id: string) => path.join(root, "dist/azskills-marketplace/plugins", id);
const json = async (file: string) => JSON.parse(await readFile(file, "utf8"));
const revision = "a".repeat(40);
const sha = blobId(Buffer.from("fixture\n"));
const files = (paths: string[]) => paths.map((file) => ({ path: file, sha, mode: "100644", type: "blob", size: 8 }));

for (const policy of policies) {
  const snapshot: Snapshot = await json(path.join(root, `plugins/${policy.id}/upstream/UPSTREAM.json`));
  const tree = { truncated: false, tree: snapshot.files.map((entry) => ({ ...entry, path: entry.source, type: "blob", size: 8 })) };
  assert.deepEqual(inventory(policy, snapshot.revision, tree), snapshot);
  await verifyPayload(path.join(root, "plugins", policy.id), snapshot);
  await verifyPayload(plugin(policy.id), snapshot);
  assert.deepEqual(changes(snapshot, { ...snapshot, revision }), []);
  for (const entry of snapshot.files) {
    const changed = { ...snapshot, files: snapshot.files.map((file) => file === entry ? { ...file, sha } : file) };
    if (entry.review) assert.throws(() => changes(snapshot, changed), /upstream drift/);
    else assert.deepEqual(changes(snapshot, changed), changed.files.filter((file) => file.source === entry.source));
  }
  assert.throws(() => changes(snapshot, { ...snapshot, files: snapshot.files.slice(1) }), /upstream drift/);
  assert.throws(() => inventory(policy, revision, { ...tree, truncated: true }), /truncated tree/);
  assert.throws(() => inventory(policy, revision, { ...tree, tree: [...tree.tree, ...files([snapshot.files[0]!.source.toUpperCase()]) ] }), /unsupported/);
  assert.throws(() => inventory(policy, revision, { ...tree, tree: tree.tree.map((entry) =>
    ({ ...entry, mode: entry.mode === "120000" ? "160000" : "120000" })) }), /unsupported/);
}

const context = await json(path.join(plugin("context-mode"), ".codex-plugin/hooks.json"));
const token = await json(path.join(plugin("tokeneconomizer"), "hooks/codex.json"));
const rtk = await json(path.join(plugin("rtk"), ".codex-plugin/plugin.json"));
const mcp = (await json(path.join(plugin("context-mode"), ".codex-plugin/mcp.json"))).mcpServers;
assert.deepEqual(Object.keys(mcp), ["context-mode"]);
assert.equal(mcp["context-mode"].default_tools_approval_mode, undefined);
assert.deepEqual(Object.keys(context.hooks).sort(), ["PostToolUse", "PreToolUse", "SessionStart", "UserPromptSubmit"]);
assert.deepEqual(Object.keys(token.hooks).sort(), ["PostToolUse", "SessionEnd", "SessionStart", "Stop", "UserPromptSubmit"]);
assert.deepEqual(token, await json(path.join(root, "plugins/tokeneconomizer/hooks/codex.json")));
assert.equal(token.hooks.SessionEnd[0].hooks[0].timeout, 3, "Codex caps SessionEnd hooks at 3 seconds");
for (const groups of Object.values({ ...context.hooks, ...token.hooks, contextPostToolUse: context.hooks.PostToolUse,
  contextSessionStart: context.hooks.SessionStart, contextUserPromptSubmit: context.hooks.UserPromptSubmit }) as { hooks: unknown[] }[][]) {
  assert.equal(groups.length, 1);
  assert.equal(groups[0]!.hooks.length, 1);
}
assert.equal(rtk.hooks, undefined);
assert.equal(rtk.mcpServers, undefined);

const tempParent = await realpath(tmpdir());
const scratch = await mkdtemp(path.join(tempParent, "azskills context integrations "));
const env = { ...process.env, AZSKILLS_TE_HOME: path.join(scratch, "te state"), CODEX_HOME: path.join(scratch, "codex"),
  HOME: scratch, USERPROFILE: scratch, CONTEXT_MODE_HOME: path.join(scratch, "context state"),
  TMP: scratch, TEMP: scratch, TMPDIR: scratch,
  TE_LOOPGUARD: "nudge", TE_FEEDBACK: "ask", TE_TOOLPRUNE: "auto", TE_MICROSKILLS: "on", TE_DISABLE: "0", TE_FOLD_SYNC: "0" };
delete (env as NodeJS.ProcessEnv).TE_SIDECALL;

try {
  const command = path.join(plugin("tokeneconomizer"), "scripts/run.mjs");
  const transcript = path.join(scratch, "fixture.jsonl");
  const sessionId = "8ad0f66a-67cf-40dc-88c3-eeba1a222a01";
  await writeFile(transcript, "");
  for (const event of Object.keys(token.hooks)) {
    const payload = { hook_event_name: event, session_id: sessionId, cwd: scratch,
      transcript_path: transcript, source: "startup", prompt: "fixture", tool_name: "Bash", tool_input: { command: "git status --short" },
      stop_hook_active: false };
    const result = spawnSync(process.execPath, [command, "hook"], { cwd: scratch, input: JSON.stringify(payload), encoding: "utf8", env });
    assert.equal(result.status, 0, `${event}: ${result.stderr}`);
    assert.equal(result.stderr, "", event);
    const output = JSON.parse(result.stdout);
    if (event === "SessionStart") assert.ok(Object.keys(output).every((key) => key === "hookSpecificOutput"));
    else assert.deepEqual(output, {}, event);
  }
  let folded = false;
  for (let attempt = 0; attempt < 50 && !folded; attempt++) {
    for (const file of await readdir(env.AZSKILLS_TE_HOME, { recursive: true })) {
      if (path.basename(file) !== "folded.json") continue;
      folded = Object.hasOwn(await json(path.join(env.AZSKILLS_TE_HOME, file)), sessionId);
      if (folded) break;
    }
    if (!folded) await delay(100);
  }
  assert.ok(folded, "TokenEconomizer's detached fold did not complete");
  await verifyPayload(plugin("tokeneconomizer"), await json(path.join(plugin("tokeneconomizer"), "upstream/UPSTREAM.json")));
  const status = spawnSync(process.execPath, [command, "status"], { cwd: scratch, encoding: "utf8", env });
  assert.equal(status.status, 0, status.stderr);
  assert.match(status.stdout, /toolprune[\s\S]*off/i);
  assert.match(status.stdout, /envfacts/i);
  await assert.rejects(readFile(path.join(scratch, ".codex/config.toml")), { code: "ENOENT" });

  const missing = spawnSync(process.execPath, [command, "hook"], { cwd: scratch, input: "{}", encoding: "utf8",
    env: { ...env, TE_PYTHON: path.join(scratch, "does not exist") } });
  assert.equal(missing.status, 0);
  assert.deepEqual(JSON.parse(missing.stdout), {});
  assert.match(missing.stderr, /requires Python 3.10/);

  const engine = mcp["context-mode"];
  const nodeVersion = process.versions.node.split(".").map(Number);
  if (nodeVersion[0]! > 24 || (nodeVersion[0] === 24 && nodeVersion[1]! >= 15)) {
    const pre = spawnSync(process.execPath, [path.join(plugin("context-mode"), "upstream/hook.mjs"), "--agent", "codex"], {
      cwd: scratch, encoding: "utf8", env, input: JSON.stringify({ hook_event_name: "PreToolUse", session_id: sessionId,
        cwd: scratch, transcript_path: transcript, tool_name: "Bash", tool_input: { command: "rtk git status --short" } }),
    });
    assert.equal(pre.status, 0, pre.stderr);
    const response = JSON.parse(pre.stdout.trim() || "{}");
    assert.notEqual(response.decision, "block");
    assert.notEqual(response.hookSpecificOutput?.permissionDecision, "deny");
    assert.equal(response.hookSpecificOutput?.updatedInput, undefined);
    const server = spawn(process.execPath, engine.args, { cwd: plugin("context-mode"), env, stdio: "pipe", windowsHide: true });
    const text = createInterface({ input: server.stdout });
    const pending = text[Symbol.asyncIterator]();
    const timer = setTimeout(() => server.kill(), 10_000);
    const closed = new Promise((resolve) => server.once("close", resolve));
    let stderr = "";
    server.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
    const rpc = async (method: string, params: object, id?: number) => {
      server.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params, ...(id === undefined ? {} : { id }) }) + "\n");
      if (id === undefined) return undefined;
      for (;;) {
        const message = await pending.next();
        assert.ok(!message.done, `MCP exited during ${method}: ${stderr}`);
        const reply = JSON.parse(message.value);
        if (reply.id !== id) continue;
        assert.equal(reply.error, undefined, JSON.stringify(reply.error));
        return reply.result;
      }
    };
    try {
      await rpc("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "azskills", version: "1" } }, 1);
      await rpc("notifications/initialized", {});
      const tools = await rpc("tools/list", {}, 2);
      for (const name of ["ctx_stats", "ctx_index", "ctx_search"]) assert.ok(tools.tools.some((tool: { name: string }) => tool.name === name));
      const stats = await rpc("tools/call", { name: "ctx_stats", arguments: {} }, 3);
      assert.notEqual(stats.isError, true);
      const distinctive = "AzSkillsDistinctiveQuokka";
      const index = await rpc("tools/call", { name: "ctx_index", arguments: { content: `# Integration fixture\n\nThe ${distinctive} verifies local indexing.`, source: "integration-fixture" } }, 4);
      assert.notEqual(index.isError, true, JSON.stringify(index));
      const search = await rpc("tools/call", { name: "ctx_search", arguments: { queries: [distinctive], source: "integration-fixture" } }, 5);
      assert.notEqual(search.isError, true, JSON.stringify(search));
      assert.match(JSON.stringify(search.content), new RegExp(`${distinctive} verifies local indexing`));
    } finally {
      clearTimeout(timer);
      text.close();
      server.kill();
      await closed;
    }
  } else {
    console.log("Context Mode MCP runtime check skipped: requires Node 24.15+.");
  }
} finally {
  assert.ok(scratch.startsWith(tempParent + path.sep));
  await rm(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

console.log("Codex context integrations: checked lock integrity and drift, registered hook boundaries, TokenEconomizer lifecycle and missing dependency, and Context Mode MCP tools when supported.");
