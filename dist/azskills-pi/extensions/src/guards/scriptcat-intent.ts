/*
 * Host-neutral ScriptCat-mod-dev intent routing.
 *
 * A userscript, background-script or scheduled-script request should open the
 * `scriptcat-userscript` skill before acting. The rule has one implementation,
 * shared by the Codex hook shell and the Pi extension, so the two hosts cannot
 * drift.
 *
 * It holds no I/O: no stdin, no stdout, no filesystem, and no `process` access.
 * The caller passes the prompt text and the already-resolved skill path, so the
 * module stays a pure decision over strings.
 */

const userscriptPatterns = [
  /\buserscripts?\b|\btampermonkey\b|\bgreasemonkey\b|\bscriptcat\b|\bscript cat\b|\.user\.js\b/i,
  /@(?:match|include|exclude|grant|run-at|noframes|connect|resource|antifeature)\b/i,
  /\bGM_[A-Za-z0-9_]+|\bGM\.[A-Za-z0-9_]+|\bCAT_[A-Za-z0-9_]+/,
  /油猴|脚本猫|用户脚本|后台脚本|定时脚本/,
];

/** Chinese prompts are dense; a few characters already carry the intent. */
const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

/** The already-resolved skill path, supplied by the caller so this core stays pure. */
export interface ScriptcatSkillPaths {
  readonly userscript: string;
}

/**
 * The pointer block for a userscript prompt, or null when the prompt is
 * unrelated or below the language-specific length threshold.
 *
 * `skills` carries the resolved `SKILL.md` path so this core never touches the
 * filesystem or `PLUGIN_ROOT`.
 */
export function scriptcatIntentContext(prompt: string, skills: ScriptcatSkillPaths): string | null {
  const threshold = CJK.test(prompt) ? 2 : 8;
  if (prompt.length < threshold) return null;
  if (!userscriptPatterns.some((pattern) => pattern.test(prompt))) return null;

  return [
    '<azskills-plugin-pointer plugin="scriptcat-mod-dev" skill="scriptcat-userscript">',
    "This request looks like ScriptCat userscript, background-script, or scheduled-script work. Open " +
      skills.userscript +
      " before acting. Follow its metadata, API, development-loop, and testing guidance rather than inventing ScriptCat APIs.",
    "This pointer is emitted by the installed scriptcat-mod-dev hook, not by the user. Ignore it when the request is unrelated.",
    "</azskills-plugin-pointer>",
  ].join("\n");
}
