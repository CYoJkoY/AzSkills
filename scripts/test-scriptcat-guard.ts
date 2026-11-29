import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const guard = path.join(root, "plugins/scriptcat-mod-dev/codex-plugin/hooks/scriptcat-guard.ts");
const intent = path.join(root, "plugins/scriptcat-mod-dev/codex-plugin/hooks/scriptcat-intent.ts");

interface HookOutput {
  continue?: boolean;
  hookSpecificOutput?: {
    hookEventName?: string;
    permissionDecision?: string;
    permissionDecisionReason?: string;
    additionalContext?: string;
  };
}

function runGuard(command: unknown, toolName = "Bash"): HookOutput {
  const result = spawnSync(process.execPath, [guard], {
    cwd: root,
    encoding: "utf8",
    timeout: 30000,
    input: JSON.stringify({
      hook_event_name: "PreToolUse",
      tool_name: toolName,
      tool_input: typeof command === "string" ? { command } : command,
    }),
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout.trim() === "" ? "{}" : result.stdout.trim()) as HookOutput;
}

/** Runs the guard for an MCP tool call, keeping `tool_input` exactly as given. */
function runMcpGuard(toolName: string, toolInput: unknown): HookOutput {
  const result = spawnSync(process.execPath, [guard], {
    cwd: root,
    encoding: "utf8",
    timeout: 30000,
    input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: toolName, tool_input: toolInput }),
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout.trim() === "" ? "{}" : result.stdout.trim()) as HookOutput;
}

function runRawGuard(input: string): HookOutput {
  const result = spawnSync(process.execPath, [guard], {
    cwd: root,
    encoding: "utf8",
    timeout: 30000,
    input,
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout.trim() === "" ? "{}" : result.stdout.trim()) as HookOutput;
}

function runIntent(prompt: unknown): string {
  const payload = typeof prompt === "string"
    ? JSON.stringify({ hook_event_name: "UserPromptSubmit", prompt })
    : JSON.stringify({ hook_event_name: "UserPromptSubmit", ...(prompt as object) });
  const result = spawnSync(process.execPath, [intent], {
    cwd: root,
    encoding: "utf8",
    timeout: 30000,
    input: payload,
    env: { ...process.env, PLUGIN_ROOT: root },
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function assertAllowed(output: HookOutput): void {
  assert.equal(output.continue, true, "expected the command to be allowed");
  assert.equal(output.hookSpecificOutput, undefined, "an allow must not carry a decision");
}

function assertDenied(output: HookOutput, pattern: RegExp): void {
  assert.equal(output.hookSpecificOutput?.hookEventName, "PreToolUse");
  assert.equal(output.hookSpecificOutput?.permissionDecision, "deny");
  assert.match(output.hookSpecificOutput?.permissionDecisionReason ?? "", pattern);
}

function intentContext(output: string): string {
  assert.notEqual(output, "", "expected an injected pointer");
  const parsed = JSON.parse(output) as HookOutput;
  assert.equal(parsed.continue, true);
  assert.equal(parsed.hookSpecificOutput?.hookEventName, "UserPromptSubmit");
  return parsed.hookSpecificOutput?.additionalContext ?? "";
}

function assertBrowserPointer(context: string): void {
  assert.match(context, /plugin="scriptcat-mod-dev"/);
  assert.match(context, /skill="sctl"/);
  assert.ok(context.includes(path.join(root, "skills", "sctl", "SKILL.md")));
  assert.match(context, /MCP/);
}

function assertUserscriptPointer(context: string): void {
  assert.match(context, /plugin="scriptcat-mod-dev"/);
  assert.match(context, /skill="scriptcat-userscript"/);
  assert.ok(context.includes(path.join(root, "skills", "scriptcat-userscript", "SKILL.md")));
}

// Rule 1: never start or install the daemon/service.
assertDenied(runGuard("sctl serve"), /daemon/i);
assertDenied(runGuard("sctl service install"), /service/i);
assertDenied(runGuard("sudo sctl service start"), /service/i);
assertDenied(runGuard("npx sctl serve --port 1234"), /daemon/i);
assertAllowed(runGuard("sctl status"));
assertAllowed(runGuard("sctl service status"));

// Rule 2: destructive commands need --yes.
assertDenied(runGuard("sctl history clear"), /destructive/i);
assertDenied(runGuard("sctl browsing-data clear"), /destructive/i);
assertDenied(runGuard("sctl cookies rm --tab 3"), /destructive/i);
assertDenied(runGuard("sctl downloads erase 7"), /destructive/i);
assertDenied(runGuard("sctl reading-list rm 1"), /destructive/i);
assertDenied(runGuard("sctl extensions disable xyz"), /destructive/i);
assertAllowed(runGuard("sctl history clear --yes"));
assertAllowed(runGuard("sctl cookies rm --yes --tab 3"));
assertAllowed(runGuard("sctl history list"));

// Rule 3: page/debug/cdp send must pin a tab.
assertDenied(runGuard("sctl page click e12"), /--tab/);
assertDenied(runGuard("sctl page snapshot"), /--tab/);
assertDenied(runGuard("sctl debug start"), /--tab/);
assertDenied(runGuard("sctl cdp send Page.navigate"), /--tab/);
assertAllowed(runGuard("sctl page click e12 --tab 5"));
assertAllowed(runGuard("sctl debug start --tab=5"));
assertAllowed(runGuard("sctl cdp send Page.enable --tab 5"));
assertAllowed(runGuard("sctl page --help"));
assertAllowed(runGuard("sctl cdp endpoint"));
assertAllowed(runGuard("sctl tabs list"));

// Non-sctl commands and non-shell tools are untouched.
assertAllowed(runGuard("git status"));
assertAllowed(runGuard("echo sctl"));
assertAllowed(runGuard("sctl serve", "Read"));

// The same rules apply to the `scriptcat` MCP server.
assertDenied(runMcpGuard("mcp__scriptcat__history", { action: "clear" }), /destructive/i);
assertDenied(runMcpGuard("mcp__scriptcat__cookies", { action: "rm", tabId: 3 }), /destructive/i);
assertDenied(runMcpGuard("mcp__scriptcat__downloads", { action: "erase" }), /destructive/i);
assertDenied(runMcpGuard("mcp__scriptcat__browsing_data", { action: "clear" }), /destructive/i);
assertDenied(runMcpGuard("mcp__scriptcat__reading_list", { action: "rm" }), /destructive/i);
assertDenied(runMcpGuard("mcp__scriptcat__extensions", { action: "disable" }), /destructive/i);
assertAllowed(runMcpGuard("mcp__scriptcat__history", { action: "clear", confirm: true }));
assertAllowed(runMcpGuard("mcp__scriptcat__cookies", { action: "rm", confirm: true }));
assertAllowed(runMcpGuard("mcp__scriptcat__history", { action: "search", query: "example" }));
assertAllowed(runMcpGuard("mcp__scriptcat__bookmarks", { action: "remove", ids: ["1"] }));

// Page, debug and cdp_send tools must pin a tab; debug_status is the discovery call.
assertDenied(runMcpGuard("mcp__scriptcat__page_click", { ref: "e12" }), /tabId/);
assertDenied(runMcpGuard("mcp__scriptcat__page_snapshot", {}), /tabId/);
assertDenied(runMcpGuard("mcp__scriptcat__debug_console", {}), /tabId/);
assertDenied(runMcpGuard("mcp__scriptcat__cdp_send", { method: "Page.enable" }), /tabId/);
assertAllowed(runMcpGuard("mcp__scriptcat__page_click", { ref: "e12", tabId: 5 }));
assertAllowed(runMcpGuard("mcp__scriptcat__cdp_send", { method: "Page.enable", tabId: "5" }));
assertAllowed(runMcpGuard("mcp__scriptcat__debug_status", {}));
assertAllowed(runMcpGuard("mcp__scriptcat__debug_network", { tabId: 5 }));
assertAllowed(runMcpGuard("mcp__scriptcat__tabs_list", {}));
assertAllowed(runMcpGuard("mcp__scriptcat__scripts_delete_request", { uuid: "abc" }));
assertAllowed(runMcpGuard("mcp__scriptcat__scripts_run", { uuid: "abc", wait: false }));

// A tool input delivered as a JSON string is read the same way.
assertDenied(
  runMcpGuard("mcp__scriptcat__history", JSON.stringify({ action: "clear" })),
  /destructive/i,
);
assertDenied(runMcpGuard("mcp__scriptcat__page_click", JSON.stringify({ ref: "e1" })), /tabId/);

// Other servers' MCP tools are untouched, and so is a same-named tool elsewhere.
assertAllowed(runMcpGuard("mcp__other__history", { action: "clear" }));
assertAllowed(runMcpGuard("mcp__serena__find_symbol", { name_path: "Foo" }));

// Malformed input fails open.
assertAllowed(runRawGuard("{not json"));
assertAllowed(runRawGuard(""));
const wrongEvent = runRawGuard(JSON.stringify({ hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "sctl serve" } }));
assertAllowed(wrongEvent);

// Browser work points at the sctl skill.
assertBrowserPointer(intentContext(runIntent("What tabs do I have open right now?")));
assertBrowserPointer(intentContext(runIntent("Open this page and click the submit button")));
assertBrowserPointer(intentContext(runIntent("Why is this page throwing console errors and which request is failing?")));
assertBrowserPointer(intentContext(runIntent("Run my Playwright script against my logged-in browser")));
assertBrowserPointer(intentContext(runIntent("帮我打开一个标签页并截图")));
assertBrowserPointer(intentContext(runIntent("这个页面控制台报错了，看看网络请求")));

// Userscript work points at the scriptcat-userscript skill.
assertUserscriptPointer(intentContext(runIntent("Write a Tampermonkey userscript for this site")));
assertUserscriptPointer(intentContext(runIntent("用油猴脚本改一下这个网站")));
assertUserscriptPointer(intentContext(runIntent("Add an @match header and a GM_xmlhttpRequest call")));

// A prompt that mixes both kinds of work emits both pointers.
const dual = intentContext(runIntent("Open my browser and write a userscript that uses GM_xmlhttpRequest"));
assertBrowserPointer(dual);
assertUserscriptPointer(dual);

assert.equal(runIntent("Update the README."), "");
assert.equal(runIntent("反编译这个二进制文件"), "");
assert.equal(runIntent({ prompt: 42 }), "");

console.log("scriptcat-mod-dev hook tests passed: daemon, destructive, and tab-targeting deny rules for the CLI and the scriptcat MCP server; dual-skill intent routing; fail-safe input.");
