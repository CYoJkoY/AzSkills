/*
 * Skill routing over the repository's own catalogs.
 *
 * AzSkills already knows how a request maps to a workflow: `skills.json` names
 * the modules, their families, and the alias spellings that resolve to them, and
 * the plugin catalog says which plugin carries each module. Neither host could
 * ask that question directly, so the model had to guess from a skill list.
 *
 * This module turns those two catalogs into a searchable index. It is pure: the
 * catalogs arrive as data and nothing here touches the filesystem, the network,
 * stdin, or a child process. The Pi extension exposes it as a tool and a
 * command, and any other host can do the same without re-implementing the match.
 */

/** The parts of `skills.json` this index needs. */
export interface SkillCatalogInput {
  readonly version?: string;
  readonly families?: Record<string, { readonly label?: string; readonly purpose?: string }>;
  readonly aliases?: readonly { readonly id: string; readonly canonical?: string; readonly mode?: string }[];
  readonly modules?: readonly {
    readonly id: string;
    readonly path?: string;
    readonly family?: string;
    readonly role?: string;
    readonly modes?: readonly string[];
  }[];
}

/** The parts of the plugin catalog this index needs. */
export interface PluginCatalogInput {
  readonly plugins?: readonly {
    readonly id: string;
    readonly kind?: string;
    readonly description?: string;
    readonly modules?: readonly string[];
    /** Skill directory names a standalone plugin ships under `plugins/<id>/skills/`. */
    readonly skills?: readonly string[];
  }[];
}

export interface RouteEntry {
  /** Canonical module id, for example `ui-design`. */
  readonly module: string;
  /** Family id the module belongs to, when the catalog names one. */
  readonly family: string | null;
  /** Human label for the family. */
  readonly familyLabel: string | null;
  /** One-line role of the module. */
  readonly role: string;
  /** Plugin that ships this module, when the plugin catalog resolves it. */
  readonly plugin: string | null;
  /** Path of the skill file to open, relative to the package or repository root. */
  readonly skill: string;
  /**
   * The file holding this module's own instructions, relative to the same root.
   *
   * A module owned by a plugin usually resolves to that plugin's `SKILL.md`, which is
   * an index page — it names the sibling contracts and says not to act from the index
   * alone. This field is the contract itself, so a caller that wants to follow the
   * workflow reads it instead of reading the page that points at it.
   */
  readonly workflow: string;
  /** Alternative spellings that resolve to this module. */
  readonly aliases: readonly string[];
}

export interface RouteIndex {
  readonly version: string;
  readonly entries: readonly RouteEntry[];
}

/**
 * How strongly a request must match before a caller hands over the whole contract.
 *
 * Routing is deliberately permissive: `routeQuery` is a map, and a weak guess there
 * costs one glance. Loading a workflow is the opposite trade, because the answer
 * becomes instructions a model follows — a wrong match is worse than no match.
 *
 * Measured on this catalogue, unrelated requests top out at 5: `fix a bug in a Python
 * script` reaches `scriptcat-userscript` on the word *script*, and `deploy the app to
 * production` reaches `remotion-production` on *production*, because a module id may
 * contain an ordinary word. Covered requests that read naturally start at 6.
 * `src/routing-confidence.ts` reprints that measurement against the live catalogue and
 * fails if an unrelated request ever reaches this floor.
 */
export const WORKFLOW_CONFIDENCE = 6;

const words = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2);

/** Build the index once; both catalogs are small and already parsed. */
export function buildRouteIndex(skills: SkillCatalogInput, catalog: PluginCatalogInput): RouteIndex {
  const aliasesByCanonical = new Map<string, string[]>();
  for (const alias of skills.aliases ?? []) {
    const canonical = alias.canonical ?? alias.id;
    const list = aliasesByCanonical.get(canonical) ?? [];
    list.push(alias.id);
    aliasesByCanonical.set(canonical, list);
  }
  const pluginByModule = new Map<string, string>();
  for (const plugin of catalog.plugins ?? []) {
    for (const module of plugin.modules ?? []) {
      if (!pluginByModule.has(module)) pluginByModule.set(module, plugin.id);
    }
  }
  const entries = (skills.modules ?? []).map((module): RouteEntry => {
    const plugin = pluginByModule.get(module.id) ?? null;
    return {
      module: module.id,
      family: module.family ?? null,
      familyLabel: module.family === undefined ? null : (skills.families?.[module.family]?.label ?? module.family),
      role: module.role ?? "",
      plugin,
      // A module with no owning plugin is still openable through its own file.
      skill: plugin === null ? (module.path ?? "") : "skills/" + plugin + "/SKILL.md",
      // The module's own file wins: when the catalog names one, it is the contract
      // and the plugin index is only the way in.
      workflow: module.path ?? (plugin === null ? "" : "skills/" + plugin + "/SKILL.md"),
      aliases: aliasesByCanonical.get(module.id) ?? [],
    };
  });
  // A standalone plugin owns no skill module, so `skills.json` never names it. Its
  // skills still ship to Pi, and a routing answer that ignored them would point a
  // ScriptCat request at nothing.
  for (const plugin of catalog.plugins ?? []) {
    if (plugin.kind === 'module') continue;
    for (const name of plugin.skills ?? []) {
      entries.push({
        module: name,
        family: null,
        familyLabel: null,
        role: plugin.description ?? "",
        plugin: plugin.id,
        skill: "skills/" + name + "/SKILL.md",
        workflow: "skills/" + name + "/SKILL.md",
        aliases: aliasesByCanonical.get(name) ?? [],
      });
    }
  }
  return { version: skills.version ?? "", entries };
}

export interface RouteMatch {
  readonly entry: RouteEntry;
  readonly score: number;
}

/**
 * Score one entry against a request.
 *
 * A whole-word hit on the module id or an alias is the strongest signal; the
 * family and the role text are context. Substring hits are deliberately weak so
 * that a stray word does not outrank an exact alias.
 */
function scoreEntry(entry: RouteEntry, request: string, tokens: readonly string[]): number {
  let score = 0;
  const haystack = (entry.module + " " + entry.aliases.join(" ") + " " + entry.role).toLowerCase();
  for (const token of tokens) {
    if (entry.module.toLowerCase() === token) score += 10;
    else if (entry.aliases.some((alias) => alias.toLowerCase() === token)) score += 8;
    else if (entry.module.toLowerCase().includes(token)) score += 4;
    else if (entry.aliases.some((alias) => alias.toLowerCase().includes(token))) score += 3;
    else if (haystack.includes(token)) score += 1;
  }
  // The joined request catches two-word names such as "script cat" or "godot 3".
  const joined = tokens.join(" ");
  if (joined !== "" && entry.module.toLowerCase().includes(joined)) score += 4;
  if (joined !== "" && entry.aliases.some((alias) => alias.toLowerCase().includes(joined))) score += 3;
  if (score === 0 && request.trim() === "") score = 1;
  return score;
}

/** Rank the index for one request. Ties fall back to catalog order, so results are stable. */
export function routeQuery(index: RouteIndex, request: string, limit = 3): RouteMatch[] {
  const tokens = words(request);
  const scored = index.entries
    .map((entry, order) => ({ entry, order, score: scoreEntry(entry, request, tokens) }))
    .filter((match) => match.score > 0)
    .sort((left, right) => right.score - left.score || left.order - right.order)
    .slice(0, Math.max(1, limit));
  return scored.map(({ entry, score }) => ({ entry, score }));
}

/** One line per match, in the shape a model reads best. */
export function formatRoute(index: RouteIndex, request: string, limit = 3): string {
  const matches = routeQuery(index, request, limit);
  if (matches.length === 0) {
    return (
      "No AzSkills module matched " +
      JSON.stringify(request) +
      ". Open " +
      (index.entries[0]?.skill ?? "skills/SKILL.md") +
      " to choose a workflow, or ask again with the task's own words."
    );
  }
  const lines = matches.map((match) => {
    const family = match.entry.familyLabel === null ? "" : " (family: " + match.entry.familyLabel + ")";
    const aliases = match.entry.aliases.length === 0 ? "" : "; aliases: " + match.entry.aliases.join(", ");
    return (
      "- " +
      match.entry.module +
      family +
      " — " +
      match.entry.role +
      "\n  Open " +
      match.entry.skill +
      aliases
    );
  });
  return "AzSkills routing for " + JSON.stringify(request) + " (catalog " + index.version + "):\n" + lines.join("\n");
}