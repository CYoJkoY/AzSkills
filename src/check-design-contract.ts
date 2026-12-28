import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { contrastHex } from "../plugins/scientific-figures/scripts/color-contrast.ts";

const read = (path: string): string => readFileSync(new URL("../" + path, import.meta.url), "utf8");
for (const path of ["plugins/design-system/references/design-md-adapter.md", "plugins/design-system/references/design-md-schema.md", "plugins/design-system/references/source-format-matrix.md", "plugins/design-system/wabi-press-theme.ts"]) {
  assert.ok(existsSync(new URL("../" + path, import.meta.url)), "Missing compatibility entry: " + path);
}
const design = read("docs/DESIGN.md");
assert.match(design, /^name: azskills-wabi-press$/m);
for (const term of ["NO_COLOR", "grapheme", "VSCodium"]) assert.ok(design.includes(term), "Missing retained contract: " + term);
for (const path of ["skills/modules/ui-design.md", "plugins/architecture/references/runtime-selection.md"]) {
  assert.ok(read(path).includes("Terminal / TUI contract"), "Missing terminal guidance: " + path);
}
for (const heading of ["Contract", "Workflow", "Quality gates", "Output contract"]) {
  assert.ok(read("skills/modules/ui-design.md").includes("## " + heading), "Missing UI contract: " + heading);
}
assert.match(read("skills/modules/design-system.md"), /^name: design-system$/m);
for (const heading of ["Workbench layout", "Interaction contract", "Accessibility and responsiveness", "Scenario adaptation", "Layer scope", "Terminal / TUI contract", "Editorial reading contract", "Visual QA"]) {
  assert.ok(design.includes("## " + heading), "Missing contract section: " + heading);
}
const css = read("plugins/design-system/wabi-press.css");
for (const [alias, target] of Object.entries({canvas:"bg-canvas", surface:"bg-surface", text:"text-primary", "text-muted":"text-muted", accent:"accent-cinnabar", focus:"accent-indigo", success:"accent-moss", warning:"accent-ochre", danger:"accent-cinnabar"})) {
  assert.ok(css.includes("--wb-" + alias + ": var(--" + target + ");"), "Independent tool color: " + alias);
}
for (const selector of [".wb-shell", ".wb-sidebar", ".wb-statusbar", ".wabi-card", ".editorial-prose", 'html:not([data-surface="workbench"])']) {
  assert.ok(css.includes(selector), "Missing surface compatibility: " + selector);
}
assert.match(css, /--wb-row-height: 26px/);
assert.match(css, /prefers-reduced-motion/);
assert.doesNotMatch(css, /#(?:0B57D0|A8C7FA|F7F8FA|18191C)/i);
assert.doesNotMatch(css, /html\[data-surface="editorial"\]\s*\{/);
const preview = read("plugins/design-system/preview/index.html");
const root = preview.match(/<html\b[^>]*>/)?.[0];
assert.ok(root, "Preview must declare an <html> element.");
assert.doesNotMatch(root, /data-surface=/, "Default preview must not require an opt-in attribute.");
assert.match(preview, /id="workbench-view"[^>]* hidden/);
const editorialView = preview.match(/<div id="editorial-view"[^>]*>/)?.[0];
assert.ok(editorialView, "Preview must declare the editorial view.");
assert.doesNotMatch(editorialView, /hidden/);
for (const id of ["skill-search", "theme-toggle", "density", "surface-workbench", "surface-editorial"]) {
  assert.ok(preview.includes('id="' + id + '"'), "Missing interactive preview: " + id);
}
assert.match(preview, /delete root.dataset.surface/);
for (const path of ["skills/modules/design-system.md", "skills/modules/ui-design.md", "skills/modules/frontend-slides.md", "skills/modules/readme-craft.md"]) {
  assert.ok(read(path).includes("docs/design-intelligence.md#default-visual-direction"), "Missing shared fallback: " + path);
}
const intelligence = read("docs/design-intelligence.md");
assert.match(intelligence, /## Default visual direction/);
assert.match(intelligence, /platform constraints take priority/);
assert.doesNotMatch(read("README.md") + design, /workbench layer is the default|editorial layer is opt-in/i);

const baselinePath = "plugins/ui-design/references/default-ui-baseline.md";
assert.ok(read("skills/modules/ui-design.md").includes("../../" + baselinePath));
assert.match(read(baselinePath), /\]\(\.\.\/preview\/index\.html\)/);
assert.ok(read(baselinePath).includes("(apple-inspired-ui.md)"));
const appleReference = read("plugins/ui-design/references/apple-inspired-ui.md");
assert.match(appleReference, /developer\.apple\.com\/videos\/play\/wwdc2025\//);
assert.ok(read("skills/modules/ui-design.md").includes("../../plugins/ui-design/references/apple-inspired-ui.md"));
const calmReference = read("plugins/ui-design/references/calm-ui.md");
for (const host of ["developer.apple.com", "m3.material.io", "fluent2.microsoft.design"]) {
  assert.ok(calmReference.includes(host), "Missing calm UI source: " + host);
}
assert.ok(read("skills/modules/ui-design.md").includes("../../plugins/ui-design/references/calm-ui.md"));
assert.ok(read(baselinePath).includes("(calm-ui.md)"));
assert.ok(intelligence.includes("(../plugins/ui-design/references/calm-ui.md)"));
const baselinePreview = read("plugins/ui-design/preview/index.html");
for (const asset of ["baseline.css", "preview.js"]) {
  assert.ok(baselinePreview.includes('="' + asset + '"'), "Missing local preview asset: " + asset);
  assert.ok(existsSync(new URL("../plugins/ui-design/preview/" + asset, import.meta.url)));
}
assert.doesNotMatch(baselinePreview, /(?:src|href)=["'](?:https?:)?\/\//i);
const baselineCss = read("plugins/ui-design/preview/baseline.css");
assert.match(baselinePreview, /<span data-review-label>Mark reviewed<\/span>\s*<span class="action-size" aria-hidden="true">Mark reviewed<\/span>/);
assert.match(baselineCss, /\.action\s*\{[^}]*place-items: center;/);
assert.match(baselineCss, /\.action-size\s*\{\s*visibility: hidden;/);
assert.match(baselineCss, /\.filters\s*\{[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
assert.ok(read("plugins/ui-design/preview/preview.js").includes('reviewLabel.textContent = done ? "Reviewed" : "Mark reviewed";'));
assert.doesNotMatch(baselineCss, /\.record\b[^{}]*\{[^{}]*border-(?:left|inline-start)/);
assert.doesNotMatch(css, /\.wb-activity-button[^{}]*\{[^{}]*border-(?:left|inline-start)/);
assert.doesNotMatch(css, /\.wb-(?:list-item|group-child)[^{}]*::before/);
const editorialPreview = read("plugins/design-system/preview/index.html");
for (const [preview, quoteClass] of [[editorialPreview, "pull-quote"], [baselinePreview, "field-quote"]] as const) {
  assert.ok(preview.includes(`<figure class="${quoteClass}">`));
  assert.match(preview, /<blockquote>[^<]+<\/blockquote>\s*<figcaption\b/);
}
assert.ok(existsSync(new URL("../plugins/design-system/quote-ripple.svg", import.meta.url)));
assert.ok(css.includes('url("quote-ripple.svg")'));
assert.ok(baselineCss.includes('url("../../design-system/quote-ripple.svg")'));
assert.match(baselinePreview, /class="landscape"[^>]*aria-hidden="true"[^>]*focusable="false"/);
assert.equal((baselinePreview.match(/class="subject"/g) ?? []).length, 3);
assert.match(baselineCss, /\.landscape\s*\{[^}]*pointer-events: none/);
assert.match(baselineCss, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*button\s*\{ transition: none;/);
const palette = (selector: string): Record<string, string> => {
  const start = baselineCss.indexOf(selector + " {");
  assert.ok(start >= 0, "Missing palette: " + selector);
  const block = baselineCss.slice(start).split("}")[0] ?? "";
  return Object.fromEntries(Array.from(block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi), (match) => [match[1], match[2]]));
};
const light = palette(":root");
for (const [theme, queue, guide] of [
  ["light", light, palette("\n#guide")],
  ["dark", { ...light, ...palette(':root[data-theme="dark"]') }, palette(':root[data-theme="dark"] #guide')],
] as const) {
  const check = (colors: Record<string, string>, first: string, second: string, minimum: number): void => {
    const foreground = colors[first];
    const background = colors[second];
    assert.ok(foreground && background, `Missing ${theme} color pair: ${first}/${second}`);
    const ratio = contrastHex(foreground, background);
    assert.ok(ratio >= minimum, `${theme} ${first}/${second}: ${ratio.toFixed(2)} < ${minimum}`);
  };
  for (const background of ["canvas", "surface", "selection"]) {
    for (const text of ["text", "muted", "identity"]) check(queue, text, background, 4.5);
    check(queue, "focus", background, 3);
  }
  for (const background of ["action", "hover", "press"]) check(queue, "on-action", background, 4.5);
  for (const status of ["review", "reviewed"]) {
    for (const background of ["surface", "canvas", "selection"]) check(queue, status, background, 4.5);
  }
  for (const background of ["canvas", "surface"]) check(queue, "outline", background, 3);
  const diagram = { ...queue, ...guide };
  for (const background of ["bank", "water"]) {
    check(diagram, "text", background, 4.5);
    check(diagram, "muted", background, 3);
  }
}

for (const path of ["docs/assets/azskills-hero.svg", "docs/assets/azskills-hero-dark.svg", "docs/assets/readme/support-cta.svg", "docs/assets/readme/support-cta-dark.svg"]) {
  const svg = read(path);
  assert.match(svg, /aria-labelledby="title desc"/);
  assert.match(svg, /<title id="title">.+<\/title>/);
  assert.match(svg, /<desc id="desc">.+<\/desc>/);
  assert.doesNotMatch(svg, /radialGradient|opacity="0\.0[45]"|rx="12"|#0B57D0|#A8C7FA/);
  assert.ok(svg.includes(path.includes("dark") ? "#E18C7C" : "#A6382A"), "Missing material accent: " + path);
}
const icons = readdirSync(new URL("../docs/assets/readme/icons/", import.meta.url)).filter((name) => name.endsWith(".svg"));
assert.ok(icons.length > 0);
for (const name of icons) {
  const icon = read("docs/assets/readme/icons/" + name);
  assert.match(icon, /svg\{color:#A6382A\}/);
  assert.match(icon, /@media\(prefers-color-scheme:dark\)\{svg\{color:#E18C7C\}\}/);
}
console.log("Design contract passed: default material, compatible tools, UI baseline preview contrast and " + icons.length + " theme-aware icons.");
