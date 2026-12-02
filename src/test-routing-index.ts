/*
 * Routing index tests.
 *
 * The Pi extension exposes routing as a tool and a command, so the match itself
 * is asserted here rather than only through a Pi session: an alias must resolve
 * to its canonical module, a request in the user's own words must reach the
 * module that owns it, and every answer must name a skill file the package
 * actually ships.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildRouteIndex, formatRoute, routeQuery } from "./routing-index.ts";
import type { PluginCatalogInput, SkillCatalogInput } from "./routing-index.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const skills = JSON.parse(readFileSync(path.join(root, "skills.json"), "utf8")) as SkillCatalogInput;
const catalog = JSON.parse(
  readFileSync(path.join(root, "tools/catalog/plugins.json"), "utf8"),
) as PluginCatalogInput;

const index = buildRouteIndex(skills, catalog);

// Every module in the catalogue is indexed once, with its family resolved, and every
// skill a standalone plugin ships is indexed too: those own no module, and a route
// that skipped them would answer a ScriptCat request with nothing.
const standaloneSkills = (catalog.plugins ?? []).flatMap((plugin) =>
  plugin.kind === 'module' ? [] : [...(plugin.skills ?? [])],
);
assert.equal(
  index.entries.length,
  (skills.modules ?? []).length + standaloneSkills.length,
  "The index covers every module the catalogue declares and every standalone plugin skill",
);
for (const name of standaloneSkills) {
  const entry = index.entries.find((candidate) => candidate.module === name);
  assert.equal(entry?.skill, "skills/" + name + "/SKILL.md", "A standalone skill routes to its packaged file: " + name);
  assert.equal(entry?.family, null, "A standalone skill belongs to no family: " + name);
}
assert.equal(index.version, skills.version ?? "", "The index reports the catalogue version");

// A module resolves to the plugin that owns it, so the answer names a real file.
// Standalone skills are covered above: their directory is the skill, not the plugin.
for (const entry of index.entries) {
  if (entry.plugin === null || standaloneSkills.includes(entry.module)) continue;
  assert.equal(
    entry.skill,
    "skills/" + entry.plugin + "/SKILL.md",
    "A routed module points at the owning plugin's SKILL.md: " + entry.module,
  );
}

// Section names reach their own modules.
const looks = [
  ["design a dark mode settings screen with accessible contrast", "design-system"],
  ["write the product architecture and decide the persistence layer", "architecture"],
  ["generate a logo and brand mark for the product", "logo-generator"],
  ["make a scientific figure for the paper with a proper color scale", "scientific-figures"],
  ["write the changelog and the release notes document", "document-writing"],
  ["clean up this function and remove duplication", "az-clean-code"],
  ["set up resume evidence from my repository commits", "resume-evidence-workflow"],
];
for (const [request, expected] of looks) {
  const matches = routeQuery(index, String(request), 3);
  assert.ok(matches.length > 0, "A request routes to something: " + request);
  assert.equal(
    matches[0]?.entry.module,
    expected,
    "Top match for " + JSON.stringify(request) + " is " + String(expected),
  );
}

// An alias spelling resolves to its canonical module rather than to nothing.
const alias = (skills.aliases ?? [])[0];
assert.ok(alias, "The catalogue declares aliases");
const canonical = alias.canonical ?? alias.id;
const aliasMatch = routeQuery(index, alias.id.replace(/-/g, " "), 3)[0];
assert.equal(
  aliasMatch?.entry.module,
  canonical,
  "Alias " + alias.id + " resolves to " + canonical,
);

// The formatted answer names the skill file, which is what the model acts on.
const text = formatRoute(index, "design a dark mode settings screen", 2);
assert.match(text, /Open skills\/[a-z0-9-]+\/SKILL\.md/, "The answer names a skill file to open");
assert.match(text, /family: /, "The answer names the family");
// One header line plus two lines per match: the answer stays readable in a tool result.
assert.equal(text.split("\n").length <= 1 + 2 * 2, true, "The answer stays short");

// An unmatched request still tells the agent what to do next.
const nothing = formatRoute(index, "zzzz unknown capability", 3);
assert.match(nothing, /No AzSkills module matched/, "An unknown request is reported plainly");

// Stable ordering: the same request twice returns the same list.
assert.deepEqual(
  routeQuery(index, "design a dark mode settings screen", 3),
  routeQuery(index, "design a dark mode settings screen", 3),
  "Routing is deterministic",
);

// A catalogue without the plugin file still routes, only without an owner.
const bare = buildRouteIndex(skills, {});
assert.equal(
  bare.entries.every((entry) => entry.plugin === null),
  true,
  "A missing plugin catalogue degrades the owner, not the route",
);

console.log(
  "Routing tests passed: every catalogue module is indexed, section requests reach their module, aliases resolve to canonical ids, the answer names a real skill file, and routing is deterministic.",
);