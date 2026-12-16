/*
 * Host-neutral visual-plugin pointer.
 *
 * A plugin skill only fires when the prompt matches the plugin description, and
 * broad visual requests often fail that match. The rule this module owns is the
 * deterministic pointer to the owning router skill: for one visual plugin and
 * one prompt, either the text naming that skill, or nothing.
 *
 * The profiles below are the whole judgement. Matching is case-insensitive, the
 * Chinese patterns cover the same requests as the English ones, and a prompt
 * that matches none of a plugin's patterns stays silent so an unrelated turn is
 * never steered. The pointer injects context; it cannot force the model to
 * follow it.
 *
 * It holds no I/O: no stdin, no stdout, no child process, no filesystem, no
 * environment, and no `process` access. The prompt text, the already-trimmed
 * prompt the caller read from the hook event, and `PLUGIN_ROOT` all arrive as
 * parameters. The Codex hook shell calls it, so the pointer has one
 * implementation.
 */

import path from 'node:path';

/** The three visual plugin families that ship their own pointer profile. */
export type VisualPlugin = 'design' | 'visual-assets' | 'visual-production';

interface Profile {
  readonly label: string;
  readonly patterns: readonly RegExp[];
}

const profiles: Readonly<Record<VisualPlugin, Profile>> = {
  design: {
    label: 'interface and design-system work',
    patterns: [
      /\bui\b/i,
      /\bux\b/i,
      /user interface/i,
      /interface design/i,
      /design system/i,
      /design token/i,
      /\bfigma\b/i,
      /\bwireframe/i,
      /\bprototype\b/i,
      /responsive (?:layout|design)/i,
      /visual hierarchy/i,
      /micro-?interaction/i,
      /motion design/i,
      /animation (?:spec|curve|easing)/i,
      /accessibilit|\ba11y\b/i,
      /界面(?:设计|稿|原型)/,
      /交互设计|用户体验/,
      /设计系统|设计规范|设计令牌/,
      /线框(?:图|稿)/,
      /响应式(?:布局|设计)/,
      /视觉层级|视觉层次/,
      /微交互/,
      /动效|动画(?:规范|曲线|节奏)/,
      /无障碍|可访问性/,
    ],
  },
  'visual-assets': {
    label: 'logo, image, and figure work',
    patterns: [
      /\blogo\b/i,
      /\bwordmark\b/i,
      /\bicon\b/i,
      /\bfavicon\b/i,
      /brand mark/i,
      /image treatment/i,
      /editorial (?:image|diptych|photo)/i,
      /scientific figure/i,
      /medical (?:figure|illustration|schematic)/i,
      /\bschematic\b/i,
      /品牌标识|品牌标志|标志设计/,
      /图标/,
      /插图|配图|封面图|海报/,
      /科学(?:示意图|插图)|医学插图|示意图/,
      /图形摘要|图文摘要/,
    ],
  },
  'visual-production': {
    label: 'slides, reports, and video production',
    patterns: [
      /\bslides?\b/i,
      /\bdeck\b/i,
      /\bpresentation\b/i,
      /\bppt\b/i,
      /\b(?:academic|scientific|research) poster\b/i,
      /\bposter presentation\b/i,
      /\bremotion\b/i,
      /\braea\b/i,
      /\bvideo\b/i,
      /render(?:ing)? (?:video|frames)/i,
      /html report/i,
      /幻灯片|演示文稿|演示页面|讲义/,
      /汇报(?:材料|文档|PPT|稿)/,
      /科研(?:展报|海报|演示|汇报|竞赛答辩|答辩PPT)/,
      /学术(?:展报|海报|演示|汇报|竞赛答辩|答辩)/,
      /研究(?:项目|成果).{0,8}(?:幻灯片|演示|答辩|展报)/,
      /(?:论文|博士|硕士)?答辩(?:PPT|演示|幻灯片)?/,
      /创新项目路演/,
      /视频|渲染帧|视频渲染/,
      /网页报告|报告页|HTML\s*报告/,
      /分镜/,
    ],
  },
};

/** Shortest prompt that can describe a visual request; anything shorter stays silent. */
export const MIN_PROMPT_LENGTH = 8;

/** True when the value is one of the three visual plugin ids. */
export function isVisualPlugin(value: unknown): value is VisualPlugin {
  return typeof value === 'string' && Object.hasOwn(profiles, value);
}

/**
 * The pointer a prompt earns for one plugin, or null when the request is not
 * that plugin's.
 *
 * `prompt` must already be trimmed, and `pluginRoot` is the caller's
 * `PLUGIN_ROOT`; when it is absent or empty the skill path stays relative to the
 * plugin directory, which is what an installed package resolves.
 */
export function visualPointer(plugin: VisualPlugin, prompt: string, pluginRoot: string | null): string | null {
  if (prompt.length < MIN_PROMPT_LENGTH) return null;
  const profile = profiles[plugin];
  if (!profile.patterns.some((pattern) => pattern.test(prompt))) return null;

  const skill = pluginRoot
    ? path.join(pluginRoot, 'skills', plugin, 'SKILL.md')
    : path.join('skills', plugin, 'SKILL.md');

  return [
    '<azskills-visual-pointer plugin="' + plugin + '">',
    'The request looks like ' + profile.label + '. Open ' + skill + ' before you',
    'start, then follow the member contract and modes it lists.',
    'This pointer comes from an installed AzSkills hook, not from the user.',
    'Ignore it if the task is clearly unrelated.',
    '</azskills-visual-pointer>',
  ].join('\n');
}
