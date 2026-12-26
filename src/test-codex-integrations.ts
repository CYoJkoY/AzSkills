import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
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

async function testRtkRuntime(scratch: string): Promise<void> {
  const resolver = path.join(plugin("rtk"), "scripts/resolve.mjs");
  for (const args of [["push"], ["status", "--ignored"], ["ctx_search"]]) {
    const invalid = spawnSync(process.execPath, [resolver, ...args], { cwd: scratch, encoding: "utf8" });
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /status, changes, history/);
  }
  const { resolveRtk } = await import(pathToFileURL(resolver).href);
  const toolDir = path.join(scratch, "fixture executables");
  const cacheBase = path.join(scratch, "rtk cache base");
  const cacheDir = path.join(cacheBase, "azskills", "rtk");
  const suffix = process.platform === "win32" ? ".exe" : "";
  const binary = path.join(toolDir, "rtk" + suffix);
  const target = `${process.platform}-x64`;
  const fixture = "fixture archive";
  const hash = createHash("sha256").update(fixture).digest("hex");
  const options = {
    env: { PATH: toolDir, LOCALAPPDATA: cacheBase, XDG_CACHE_HOME: cacheBase },
    home: scratch, arch: "x64", assets: { [target]: ["fixture.tar.gz", hash] }, report: () => {},
  };
  const expectedCache = path.join(process.platform === "darwin" ? path.join(scratch, "Library", "Caches", "azskills", "rtk") : cacheDir);
  const cached = path.join(expectedCache, `v1.4.0-${target}`, "rtk" + suffix);
  await mkdir(toolDir);
  await writeFile(binary, "existing RTK", { mode: 0o700 });
  assert.equal(await resolveRtk({ ...options, run: (command: string, args: string[]) => {
    assert.equal(command, binary);
    assert.deepEqual(args, ["--version"]);
    return { status: 0, stdout: "rtk 0.42.0\n" };
  } }), binary);
  await assert.rejects(readdir(expectedCache), { code: "ENOENT" });
  await rm(binary);

  await assert.rejects(resolveRtk(options), /GitHub CLI.*first download/);
  const cli = spawnSync(process.execPath, [resolver], {
    encoding: "utf8", env: { ...process.env, ...options.env, HOME: scratch, USERPROFILE: scratch },
  });
  assert.equal(cli.status, 1, cli.stderr);
  assert.equal(cli.stdout, "");
  assert.match(cli.stderr, /Use the native command/);

  for (const name of ["gh", "tar"]) await writeFile(path.join(toolDir, name + suffix), "fixture", { mode: 0o700 });
  let failure = "download";
  let downloads = 0;
  let extractions = 0;
  const run = (command: string, args: string[]) => {
    if (command === path.join(toolDir, "gh" + suffix)) {
      downloads++;
      assert.deepEqual(args.slice(0, -1), ["release", "download", "v1.4.0", "--repo", "rtk-ai/rtk", "--pattern", "rtk-oss-fixture.tar.gz", "--output"]);
      writeFileSync(args.at(-1)!, failure === "checksum" ? "bad archive bytes" : fixture);
      return failure === "download" ? { status: 1, stderr: "run gh auth login" } : { status: 0 };
    }
    if (command === path.join(toolDir, "tar" + suffix)) {
      extractions++;
      assert.equal(args[0], "-xf");
      assert.equal(args[2], "-C");
      if (failure === "extract") return { status: 1, stderr: "invalid archive" };
      writeFileSync(path.join(args.at(-1)!, "rtk" + suffix), "prepared RTK", { mode: 0o700 });
      writeFileSync(path.join(args.at(-1)!, "LICENSE"), "fixture terms");
      return { status: 0 };
    }
    assert.deepEqual(args, ["--version"]);
    return { status: 0, stdout: failure === "version" ? "rtk 1.3.0" : "rtk 1.4.0\n" };
  };
  for (const [kind, expected] of Object.entries({
    download: /RTK download failed.*gh auth login/,
    checksum: /archive checksum mismatch/,
    extract: /RTK extraction failed.*invalid archive/,
    version: /could not report version 1.4.0/,
  })) {
    failure = kind;
    await assert.rejects(resolveRtk({ ...options, run }), expected);
    assert.deepEqual(await readdir(expectedCache), []);
  }
  assert.equal(extractions, 2, "only a verified archive may be extracted");
  failure = "";
  assert.equal(await resolveRtk({ ...options, run }), cached);
  assert.equal(downloads, 5);
  assert.equal(await readFile(path.join(path.dirname(cached), "LICENSE"), "utf8"), "fixture terms");
  assert.deepEqual(await readdir(expectedCache), [path.basename(path.dirname(cached))]);
  assert.equal(await resolveRtk({ ...options, env: { ...options.env, PATH: "" }, run }), cached);
  assert.equal(downloads, 5, "cache hit needs neither gh nor tar nor a redownload");
}

const tempParent = await realpath(tmpdir());
const scratch = await mkdtemp(path.join(tempParent, "azskills context integrations "));
const env = { ...process.env, AZSKILLS_TE_HOME: path.join(scratch, "te state"), CODEX_HOME: path.join(scratch, "codex"),
  HOME: scratch, USERPROFILE: scratch, CONTEXT_MODE_HOME: path.join(scratch, "context state"),
  TMP: scratch, TEMP: scratch, TMPDIR: scratch,
  TE_LOOPGUARD: "nudge", TE_FEEDBACK: "ask", TE_TOOLPRUNE: "auto", TE_MICROSKILLS: "on", TE_DISABLE: "0", TE_FOLD_SYNC: "0" };
delete (env as NodeJS.ProcessEnv).TE_SIDECALL;

try {
  await testRtkRuntime(scratch);
  const original = path.join(scratch, 'git original.txt');
  const captured = spawnSync(process.execPath, [path.join(plugin('rtk'), 'scripts/resolve.mjs'), 'history', '--original', original], { cwd: root, encoding: 'utf8' });
  assert.equal(captured.status, 0, captured.stderr);
  const saved = await readFile(original);
  const receipt = JSON.parse(captured.stdout.split('\n')[0]!);
  assert.equal(receipt.sha256, createHash('sha256').update(saved).digest('hex'));
  assert.deepEqual(saved, spawnSync('git', ['log', '--oneline', '-10'], { cwd: root }).stdout);
  const collision = spawnSync(process.execPath, [path.join(plugin('rtk'), 'scripts/resolve.mjs'), 'history', '--original', original], { cwd: root, encoding: 'utf8' });
  assert.notEqual(collision.status, 0);
  assert.deepEqual(await readFile(original), saved);
  const command = path.join(plugin("tokeneconomizer"), "scripts/run.mjs");
  const observed = spawnSync(process.execPath, [command, 'hook'], { input: JSON.stringify({ hook_event_name: 'PostToolUse', tool_name: 'functions.exec_command', tool_response: 'x'.repeat(16001) }), encoding: 'utf8', env: { ...env, TE_PYTHON: 'missing-python' } });
  assert.equal(observed.status, 0);
  assert.match(JSON.parse(observed.stdout).hookSpecificOutput.additionalContext, /Context Mode.*RTK.*Headroom/);
  const { observe } = await import(pathToFileURL(path.join(plugin('tokeneconomizer'), 'scripts/observe.mjs')).href);
  for (const payload of [
    { tool_name: 'functions.exec_command', tool_response: 'small' },
    { tool_name: 'mcp__context_mode__ctx_search', tool_response: 'x'.repeat(20000) },
    { tool_name: 'mcp__headroom__headroom_compress', tool_response: 'x'.repeat(20000) },
    { tool_name: 'functions.exec_command', tool_response: 'preview_only=true' + 'x'.repeat(20000) },
    { tool_name: 'functions.exec_command', agent_id: 'child', tool_response: 'x'.repeat(20000) },
  ]) assert.deepEqual(observe(payload), {});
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
    const adapter = path.join(plugin("context-mode"), "scripts/hook.mjs");
    for (const phase of ["PreToolUse", "PostToolUse"]) {
      const matcher = new RegExp(context.hooks[phase][0].matcher);
      for (const tool of ["exec_command", "shell_command", "functions.exec_command", "Bash"]) assert.match(tool, matcher);
      assert.doesNotMatch("mcp__headroom__headroom_compress", matcher);
      for (const cmd of ["rtk git status", "& $RtkPath git log", '& "C:\\tool path\\rtk.exe" git diff',
        'node "C:/cache/rtk/0.1.3/scripts/resolve.mjs" changes', 'node "/plugins/tokeneconomizer/scripts/run.mjs" status',
        "git diff --stat", "headroom --version"]) {
        const routed = spawnSync(process.execPath, [adapter], { cwd: scratch, encoding: "utf8", env,
          input: JSON.stringify({ hook_event_name: phase, tool_name: "functions.exec_command", tool_input: { cmd } }) });
        assert.equal(routed.status, 0, routed.stderr);
        const upstreamResult = spawnSync(process.execPath, [path.join(plugin('context-mode'), 'upstream/hook.mjs'), '--agent', 'codex'], { cwd: scratch, encoding: 'utf8', env,
          input: JSON.stringify({ hook_event_name: phase, tool_name: 'Bash', tool_input: { command: cmd } }) });
        assert.deepEqual(JSON.parse(routed.stdout || '{}'), JSON.parse(upstreamResult.stdout || '{}'), cmd);
      }
    }
    const start = spawnSync(process.execPath, [adapter], { cwd: scratch, encoding: "utf8", env,
      input: JSON.stringify({ hook_event_name: "SessionStart", session_id: sessionId, cwd: scratch, transcript_path: transcript }) });
    assert.equal(start.status, 0, start.stderr);
    assert.match(JSON.parse(start.stdout).hookSpecificOutput.additionalContext, /ctx_search.*RTK.*Headroom.*TokenEconomizer/s);
    const native = spawnSync(process.execPath, [adapter], { cwd: scratch, encoding: "utf8", env,
      input: JSON.stringify({ hook_event_name: "PreToolUse", session_id: sessionId, cwd: scratch, transcript_path: transcript,
        tool_name: "functions.exec_command", tool_input: { cmd: "Get-Content fixture.txt" } }) });
    assert.equal(native.status, 0, native.stderr);
    const advice = JSON.parse(native.stdout).hookSpecificOutput;
    assert.match(advice.additionalContext, /ctx_/);
    assert.equal(advice.updatedInput, undefined);
    assert.equal(advice.permissionDecision, undefined);
    const { resolveUv } = await import(pathToFileURL(path.join(plugin("headroom"), "scripts/run.mjs")).href);
    await assert.rejects(resolveUv({ env: { PATH: "", AZSKILLS_HEADROOM_HOME: scratch }, platform: "win32", arch: "x64",
      run: () => ({ status: 1, stderr: "missing gh" }) }), /missing gh/);
    await verifyServer(false);
    if (process.env.AZSKILLS_HEADROOM_LIVE === "1") await verifyServer(true);
  } else {
    console.log("Context Mode MCP runtime check skipped: requires Node 24.15+.");
  }

  async function verifyServer(live: boolean, handoff?: { source: string; content: string }): Promise<void> {
    const headroom = (await json(path.join(plugin("headroom"), ".codex-plugin/mcp.json"))).mcpServers.headroom;
    const server = spawn(process.execPath, live ? headroom.args : engine.args, { cwd: plugin(live ? "headroom" : "context-mode"),
      env: live ? process.env : { ...env, PATH: path.join(scratch, "no package managers") }, stdio: "pipe", windowsHide: true });
    const text = createInterface({ input: server.stdout });
    const pending = text[Symbol.asyncIterator]();
    const timer = setTimeout(() => server.kill(), live ? 300_000 : 10_000);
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
      if (live) {
        for (const name of ["headroom_compress", "headroom_retrieve", "headroom_stats"]) assert.ok(tools.tools.some((tool: { name: string }) => tool.name === name));
        const content = JSON.stringify(Array.from({ length: 500 }, (_, id) => ({ id, status: id === 1 ? "HandoffQuokka" : "OK", route: "/foo/bar", time: 52 })));
        const packed = await rpc("tools/call", { name: "headroom_compress", arguments: { content } }, 3);
        assert.ok(!packed.isError, JSON.stringify(packed).slice(0, 400));
        const output = packed.content[0].text;
        const identifier = /^id=(\w+)/.exec(output)?.[1];
        assert.ok(identifier && output.length < content.length);
        assert.ok(output.length < 4500);
        assert.match(output, new RegExp(`sha256=${createHash('sha256').update(content).digest('hex')}`));
        const restored = await rpc("tools/call", { name: "headroom_retrieve", arguments: { identifier, length: content.length } }, 4);
        assert.equal(restored.content[0].text, content);
        const unknown = await rpc('tools/call', { name: 'headroom_retrieve', arguments: { identifier: 'unknown' } }, 7);
        assert.equal(unknown.isError, true);
        const unicode = '中文🦊\r\n'.repeat(300);
        const unicodePacked = await rpc('tools/call', { name: 'headroom_compress', arguments: { content: unicode, preview_chars: 256 } }, 8);
        const unicodeId = /^id=(\w+)/.exec(unicodePacked.content[0].text)![1];
        const unicodeRestored = await rpc('tools/call', { name: 'headroom_retrieve', arguments: { identifier: unicodeId, length: unicode.length } }, 9);
        assert.equal(unicodeRestored.content[0].text, unicode);
        const repeated = await rpc("tools/call", { name: "headroom_compress", arguments: { content: output } }, 5);
        assert.equal(repeated.isError, true);
        const slice = await rpc("tools/call", { name: "headroom_retrieve", arguments: { identifier, offset: 10, length: 190, for_index: true } }, 6);
        const transfer = JSON.parse(slice.content[0].text);
        assert.deepEqual(transfer, { source: `headroom-${identifier}-10-200`, content: content.slice(10, 200) });
        await verifyServer(false, transfer);
        console.log(`Headroom round trip: ${content.length} -> ${output.length} characters`);
        return;
      }
      for (const name of ["ctx_stats", "ctx_index", "ctx_search"]) assert.ok(tools.tools.some((tool: { name: string }) => tool.name === name));
      const stats = await rpc("tools/call", { name: "ctx_stats", arguments: {} }, 3);
      assert.notEqual(stats.isError, true);
      const distinctive = handoff ? "HandoffQuokka" : "AzSkillsDistinctiveQuokka";
      const input = handoff ?? { content: `# Integration fixture\n\nThe ${distinctive} verifies local indexing.`, source: "integration-fixture" };
      const index = await rpc("tools/call", { name: "ctx_index", arguments: input }, 4);
      assert.notEqual(index.isError, true, JSON.stringify(index));
      const search = await rpc("tools/call", { name: "ctx_search", arguments: { queries: [distinctive], source: input.source } }, 5);
      assert.notEqual(search.isError, true, JSON.stringify(search));
      assert.match(JSON.stringify(search.content), handoff ? /HandoffQuokka.*foo\/bar/ : /AzSkillsDistinctiveQuokka verifies local indexing/);
    } finally {
      text.close();
      server.stdin.end();
      if (!live) server.kill();
      await closed;
      clearTimeout(timer);
    }
  }
} finally {
  assert.ok(scratch.startsWith(tempParent + path.sep));
  await rm(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

console.log("Codex context integrations: checked RTK setup and failure paths, lock integrity and drift, hook boundaries, TokenEconomizer lifecycle and missing Python, and Context Mode MCP without npm when supported.");
