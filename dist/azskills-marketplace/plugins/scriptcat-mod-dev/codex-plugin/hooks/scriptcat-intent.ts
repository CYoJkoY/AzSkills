#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const browserPatterns = [
  /\bsctl\b|\bcdp\b|chrome devtools protocol|playwright|puppeteer|browser extension|devtools protocol/i,
  /\b(?:open|close|list|switch|group|pin|reload)\b[\s\S]{0,24}\btabs?\b|\btabs?\b[\s\S]{0,24}\b(?:open|close|list|switch|group|pin|reload)\b/i,
  /\b(?:click|fill|type|select|press|upload|scroll|hover)\b[\s\S]{0,32}\b(?:page|element|button|field|form|input|link)\b/i,
  /\b(?:screenshot|console|network request|request headers?|response bod(?:y|ies)|uncaught exception)\b/i,
  /\b(?:browser )?(?:cookies?|bookmarks?|history|downloads?|reading list|browsing data)\b/i,
  /\b(?:my|the user's|their|logged-in|real)\s+browser\b|\b(?:run|drive|control)\b[\s\S]{0,24}\bbrowser\b/i,
  /标签页|标签卡|浏览器|点击|填表|填写|截图|控制台|网络请求|请求头|响应体|书签|历史记录|阅读列表|下载|扩展(?:程序)?|浏览器插件|开发者工具协议|浏览器自动化/,
];

const userscriptPatterns = [
  /\buserscripts?\b|\btampermonkey\b|\bgreasemonkey\b|\bscriptcat\b|\bscript cat\b|\.user\.js\b/i,
  /@(?:match|include|exclude|grant|run-at|noframes|connect|resource|antifeature)\b/i,
  /\bGM_[A-Za-z0-9_]+|\bGM\.[A-Za-z0-9_]+|\bCAT_[A-Za-z0-9_]+/,
  /油猴|脚本猫|用户脚本|后台脚本|定时脚本/,
];

/** Chinese prompts are dense; a few characters already carry the intent. */
const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const readPrompt = (): string | null => {
  let raw = "";
  try {
    raw = fs.readFileSync(0, "utf8");
  } catch {
    return null;
  }
  try {
    const event: unknown = JSON.parse(raw);
    if (!isRecord(event) || event.hook_event_name !== "UserPromptSubmit") return null;
    return typeof event.prompt === "string" ? event.prompt.trim() : null;
  } catch {
    return null;
  }
};

const prompt = readPrompt();
if (prompt === null) process.exit(0);
const threshold = CJK.test(prompt) ? 2 : 8;
if (prompt.length < threshold) process.exit(0);

const wantsBrowser = browserPatterns.some((pattern) => pattern.test(prompt));
const wantsUserscript = userscriptPatterns.some((pattern) => pattern.test(prompt));
if (!wantsBrowser && !wantsUserscript) process.exit(0);

const pluginRoot = process.env.PLUGIN_ROOT ?? process.env.CLAUDE_PLUGIN_ROOT;
const skill = (name: string): string => pluginRoot
  ? path.join(pluginRoot, "skills", name, "SKILL.md")
  : path.join("skills", name, "SKILL.md");

const blocks: string[] = [];
if (wantsUserscript) {
  blocks.push([
    '<azskills-plugin-pointer plugin="scriptcat-mod-dev" skill="scriptcat-userscript">',
    "This request looks like ScriptCat userscript, background-script, or scheduled-script work. Open " + skill("scriptcat-userscript") + " before acting. Follow its metadata, API, development-loop, and testing guidance rather than inventing ScriptCat APIs.",
    "This pointer is emitted by the installed scriptcat-mod-dev hook, not by the user. Ignore it when the request is unrelated.",
    "</azskills-plugin-pointer>",
  ].join("\n"));
}
if (wantsBrowser) {
  blocks.push([
    '<azskills-plugin-pointer plugin="scriptcat-mod-dev" skill="sctl">',
    "This request looks like browser automation, debugging, or browser-data work. Open " + skill("sctl") + " before acting, then drive the user's real browser through the `sctl` CLI or the plugin's `scriptcat` MCP tools.",
    "When the host lists MCP tools for the `scriptcat` server (`scripts_*`, `tabs_*`, `page_*`, `debug_*`, `cdp_*`), prefer them; they and the CLI reach the same daemon, so never run both for one step.",
    "Always pin a tab -- `--tab <id>` on the CLI, the `tabId` argument on MCP -- for page/debug/cdp send, and add `--yes` or `confirm: true` to a destructive operation only when the user explicitly asked for the deletion.",
    "This pointer is emitted by the installed scriptcat-mod-dev hook, not by the user. Ignore it when the request is unrelated.",
    "</azskills-plugin-pointer>",
  ].join("\n"));
}

process.stdout.write(JSON.stringify({
  continue: true,
  hookSpecificOutput: {
    hookEventName: "UserPromptSubmit",
    additionalContext: blocks.join("\n\n"),
  },
}) + "\n");
