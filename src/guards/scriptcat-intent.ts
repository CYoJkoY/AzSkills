/*
 * Host-neutral ScriptCat-mod-dev intent routing.
 *
 * Two kinds of request should open a skill before acting: browser automation,
 * debugging, or browser-data work (the `sctl` skill), and userscript /
 * background-script / scheduled-script work (the `scriptcat-userscript` skill).
 * A single prompt can be both, so this module decides which pointers to emit
 * and builds their blocks. The rule has one implementation, shared by the Codex
 * hook shell and the Pi extension, so the two hosts cannot drift.
 *
 * It holds no I/O: no stdin, no stdout, no filesystem, and no `process` access.
 * The caller passes the prompt text and the already-resolved skill paths, so
 * the module stays a pure decision over strings.
 */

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

/** Already-resolved skill paths, supplied by the caller so this core stays pure. */
export interface ScriptcatSkillPaths {
  readonly userscript: string;
  readonly sctl: string;
}

/**
 * The pointer block for a browser and/or userscript prompt, or null when the
 * prompt is unrelated or below the language-specific length threshold.
 *
 * `skills` carries the resolved `SKILL.md` paths so this core never touches the
 * filesystem or `PLUGIN_ROOT`.
 */
export function scriptcatIntentContext(prompt: string, skills: ScriptcatSkillPaths): string | null {
  const threshold = CJK.test(prompt) ? 2 : 8;
  if (prompt.length < threshold) return null;

  const wantsBrowser = browserPatterns.some((pattern) => pattern.test(prompt));
  const wantsUserscript = userscriptPatterns.some((pattern) => pattern.test(prompt));
  if (!wantsBrowser && !wantsUserscript) return null;

  const blocks: string[] = [];
  if (wantsUserscript) {
    blocks.push([
      '<azskills-plugin-pointer plugin="scriptcat-mod-dev" skill="scriptcat-userscript">',
      "This request looks like ScriptCat userscript, background-script, or scheduled-script work. Open " + skills.userscript + " before acting. Follow its metadata, API, development-loop, and testing guidance rather than inventing ScriptCat APIs.",
      "This pointer is emitted by the installed scriptcat-mod-dev hook, not by the user. Ignore it when the request is unrelated.",
      "</azskills-plugin-pointer>",
    ].join("\n"));
  }
  if (wantsBrowser) {
    blocks.push([
      '<azskills-plugin-pointer plugin="scriptcat-mod-dev" skill="sctl">',
      "This request looks like browser automation, debugging, or browser-data work. Open " + skills.sctl + " before acting, then drive the user's real browser through the `sctl` CLI or the plugin's `scriptcat` MCP tools.",
      "When the host lists MCP tools for the `scriptcat` server (`scripts_*`, `tabs_*`, `page_*`, `debug_*`, `cdp_*`), prefer them; they and the CLI reach the same daemon, so never run both for one step.",
      "Always pin a tab -- `--tab <id>` on the CLI, the `tabId` argument on MCP -- for page/debug/cdp send, and add `--yes` or `confirm: true` to a destructive operation only when the user explicitly asked for the deletion.",
      "This pointer is emitted by the installed scriptcat-mod-dev hook, not by the user. Ignore it when the request is unrelated.",
      "</azskills-plugin-pointer>",
    ].join("\n"));
  }

  return blocks.join("\n\n");
}
