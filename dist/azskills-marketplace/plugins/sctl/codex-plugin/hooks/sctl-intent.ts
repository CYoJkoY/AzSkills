#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const patterns = [
  /\bsctl\b|scriptcat|userscript|tampermonkey|greasemonkey|\bcdp\b|chrome devtools protocol|playwright|puppeteer|browser extension|devtools protocol/i,
  /\b(?:open|close|list|switch|group|pin|reload)\b[\s\S]{0,24}\btabs?\b|\btabs?\b[\s\S]{0,24}\b(?:open|close|list|switch|group|pin|reload)\b/i,
  /\b(?:click|fill|type|select|press|upload|scroll|hover)\b[\s\S]{0,32}\b(?:page|element|button|field|form|input|link)\b/i,
  /\b(?:screenshot|console|network request|request headers?|response bod(?:y|ies)|uncaught exception)\b/i,
  /\b(?:browser )?(?:cookies?|bookmarks?|history|downloads?|reading list|browsing data)\b/i,
  /\b(?:my|the user's|their|logged-in|real)\s+browser\b|\b(?:run|drive|control)\b[\s\S]{0,24}\bbrowser\b/i,
  /标签页|标签卡|浏览器|点击|填表|填写|截图|控制台|网络请求|请求头|响应体|油猴|脚本猫|书签|历史记录|阅读列表|下载|扩展(?:程序)?|浏览器插件|开发者工具协议|浏览器自动化/,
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
if (prompt.length < threshold || !patterns.some((pattern) => pattern.test(prompt))) process.exit(0);

const pluginRoot = process.env.PLUGIN_ROOT ?? process.env.CLAUDE_PLUGIN_ROOT;
const skill = pluginRoot
  ? path.join(pluginRoot, "skills", "sctl", "SKILL.md")
  : path.join("skills", "sctl", "SKILL.md");
const context = [
  '<azskills-plugin-pointer plugin="sctl">',
  "This request looks like browser automation, debugging, or ScriptCat userscript work. Open " + skill + " before acting, then drive the user's real browser through the `sctl` CLI.",
  "Always pin a tab with `--tab <id>` for page/debug/cdp send, and add `--yes` to a destructive command only when the user explicitly asked for the deletion.",
  "This pointer is emitted by the installed sctl hook, not by the user. Ignore it when the request is unrelated.",
  "</azskills-plugin-pointer>",
].join("\n");

process.stdout.write(JSON.stringify({
  continue: true,
  hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: context },
}) + "\n");
