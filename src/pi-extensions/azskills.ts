/*
 * Native Pi capabilities for AzSkills: a `azskills_route` tool, an `/azskills`
 * command, and the session-start bucket audit.
 *
 * The skill folders and prompt templates reach Pi as resources, but nothing
 * answered the question AzSkills actually exists to answer — which workflow does
 * this request belong to, and which skill file should the agent open. Under
 * Codex that answer comes from the marketplace entry; a Pi session had only a
 * flat skill list and the model's own guess.
 *
 * This extension registers the routing catalogue as a tool and a command. The
 * match itself lives in `src/routing-index.ts`, which is pure, so a host change
 * never changes a routing decision.
 *
 * The catalogues are read from the same repository-relative locations the source
 * tree uses, so the module behaves identically in this repository and in the
 * packaged copy below `extensions/`. A missing catalogue is not fatal: the tool
 * answers with an explanation instead of breaking the session.
 */

import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildRouteIndex, formatRoute, routeQuery, WORKFLOW_CONFIDENCE } from "../routing-index.ts";
import type { PluginCatalogInput, RouteEntry, RouteIndex, SkillCatalogInput } from "../routing-index.ts";
import { bucketAuditNotice, personalSettings, projectSettings } from "../bucket-audit.ts";
import { extensionRoots, mirrorPath } from "./hook-runner.ts";

interface ToolResult {
  readonly content: readonly { readonly type: "text"; readonly text: string }[];
  readonly details?: Record<string, unknown>;
}

interface PiToolDefinition {
  name: string;
  label: string;
  description: string;
  promptSnippet?: string;
  promptGuidelines?: string[];
  parameters: Record<string, unknown>;
  execute(
    toolCallId: string,
    params: Record<string, unknown>,
    signal?: unknown,
    onUpdate?: unknown,
    ctx?: unknown,
  ): Promise<ToolResult> | ToolResult;
}

interface PiCommandDefinition {
  description: string;
  handler(args: string, ctx: Record<string, unknown>): Promise<void> | void;
}

/** Only the members this extension uses, so no host package is imported. */
interface PiNativeApi {
  registerTool?(definition: PiToolDefinition): void;
  registerCommand?(name: string, definition: PiCommandDefinition): void;
  sendMessage?(message: { customType: string; content: string; display?: boolean }, options?: { deliverAs?: "steer" | "followUp" | "nextTurn" }): void;
  on?<E>(name: string, handler: (event: E, context: { cwd?: string }) => unknown): void;
}

/**
 * Where the session-start audit looks. Pi calls the factory with the API alone, so
 * every field defaults from the package's own location; a test supplies its own and
 * needs neither a real Pi home nor a real settings file.
 */
export interface BucketAuditOverrides {
  /** Directory holding the packaged `<id>.json` manifests. */
  bucketDir?: string;
  /** Pi home, defaulting to `~/.pi/agent`. */
  piHome?: string;
  /** The user's home directory, which holds the personal settings file. */
  home?: string;
  /** The project directory whose `.pi/settings.json` may declare pins too. */
  projectDir?: string;
}

const readCatalog = <T>(relative: string): T | null => {
  try {
    return JSON.parse(readFileSync(new URL(relative, import.meta.url), "utf8")) as T;
  } catch {
    return null;
  }
};

/** Built once on load; both catalogues are small. */
function loadIndex(): RouteIndex | null {
  const skills = readCatalog<SkillCatalogInput>("../../skills.json");
  if (skills === null) return null;
  // The plugin catalogue only resolves a module to its owning plugin, so a
  // missing file degrades the answer instead of disabling it.
  const catalog = readCatalog<PluginCatalogInput>("../../tools/catalog/plugins.json") ?? {};
  return buildRouteIndex(skills, catalog);
}

/** How much of a workflow arrives in one tool result before it is truncated. */
const WORKFLOW_LIMIT = 40000;

/** The workflow a name refers to, by module id or by either spelling of an alias. */
const findWorkflow = (index: RouteIndex, name: string): RouteEntry | null => {
  const wanted = name.trim().toLowerCase();
  if (wanted === "") return null;
  return (
    index.entries.find((entry) => entry.module.toLowerCase() === wanted) ??
    index.entries.find((entry) => entry.aliases.some((alias) => alias.toLowerCase() === wanted)) ??
    null
  );
};

/**
 * A long workflow still has to arrive whole enough to follow, but a tool result that
 * swallows the context is worse than a pointer. The cut is announced, never silent.
 */
const clampWorkflow = (body: string): string =>
  body.length <= WORKFLOW_LIMIT
    ? body
    : body.slice(0, WORKFLOW_LIMIT) +
      "\n\n[truncated at " +
      WORKFLOW_LIMIT +
      " of " +
      body.length +
      " characters; read the workflow file for the rest]\n";

export default function azskills(pi: PiNativeApi, overrides: BucketAuditOverrides = {}): void {
  const index = loadIndex();
  const roots = extensionRoots(import.meta.url);

  /**
   * The text of a workflow file, read from the package that shipped it.
   *
   * Two roots hold the same repository-relative paths: the repository itself, and the
   * `extensions/` mirror inside `dist/azskills-pi`. A module contract lives in the
   * mirror (`skills/modules/...`), a standalone skill lives in the package's own
   * `skills/` tree, so both are tried before a file counts as absent.
   */
  const readWorkflow = (file: string): string | null => {
    if (file === "") return null;
    for (const root of [roots.mirror, roots.skillRoot]) {
      try {
        return readFileSync(path.join(root, ...file.split("/")), "utf8");
      } catch {
        // The next root may still have it.
      }
    }
    return null;
  };

  /**
   * The answer for one workflow: the contract itself, plus the runners-up that fit
   * less well.
   */
  const loadWorkflow = (entry: RouteEntry, alternatives: readonly RouteEntry[]): ToolResult => {
    // The contract first, the plugin index only if the contract did not travel with
    // the package: an index page is still a usable answer, a missing answer is not.
    const candidates = [entry.workflow, entry.skill].filter(
      (file, at, all) => file !== "" && all.indexOf(file) === at,
    );
    const resolved = candidates
      .map((file) => ({ file, body: readWorkflow(file) }))
      .find((candidate) => candidate.body !== null);
    const file = resolved?.file ?? candidates[0] ?? "";
    const body = resolved?.body ?? null;
    const header =
      "AzSkills workflow: " +
      entry.module +
      (entry.familyLabel === null ? "" : " (family: " + entry.familyLabel + ")") +
      "\nWorkflow file: " +
      file +
      "\n";
    const others = alternatives.map((other) => "- " + other.module + " — " + other.skill).join("\n");
    const text =
      body === null
        ? header + "\nThis workflow file could not be read from the package. Open " + entry.skill + " directly."
        : header +
          "\n" +
          clampWorkflow(body) +
          (others === "" ? "" : "\n\nOther workflows that matched:\n" + others);
    return {
      content: [{ type: "text", text }],
      details: { loaded: entry.module, file, chars: body === null ? 0 : body.length },
    };
  };

  /**
   * The bucket pins travel inside this package, so the audit can name a missing
   * third-party Pi package at the moment it would matter instead of leaving the
   * gap to surface as a capability that is silently absent. Nothing is installed
   * and no settings file is written: the notice carries the command and the
   * decision stays with the user.
   */
  pi.on?.("session_start", (_event: unknown, context: { cwd?: string }) => {
    const bucketDir = overrides.bucketDir ?? mirrorPath(roots, "bucket");
    const home = overrides.home ?? os.homedir();
    const projectDir = overrides.projectDir ?? context?.cwd ?? process.cwd();
    const notice = bucketAuditNotice({
      bucketDir,
      settingsFiles: [personalSettings(home), projectSettings(projectDir)],
      piHome: overrides.piHome ?? path.join(home, ".pi", "agent"),
    });
    if (notice === null) return undefined;
    pi.sendMessage?.({ customType: "azskills-bucket-audit", content: notice, display: true }, { deliverAs: "nextTurn" });
    return undefined;
  });

  const answer = (request: string, limit: number): string =>
    index === null
      ? "The AzSkills catalogue is not readable from this package, so routing is unavailable. Open skills/SKILL.md directly to choose a workflow."
      : formatRoute(index, request, limit);

  pi.registerTool?.({
    name: "azskills_route",
    label: "AzSkills Route",
    description:
      "Map a request to AzSkills workflows. Returns the best-matching modules with their family, aliases and the skill file to open.",
    promptSnippet: "Map a request to AzSkills workflows and the skill file to open",
    promptGuidelines: [
      "Use azskills_route when you need the ranked candidates for a task and the file each one lives in, without loading a workflow body.",
      "Use azskills_route rather than guessing a workflow name when the user's wording could belong to more than one AzSkills workflow.",
    ],
    parameters: {
      type: "object",
      properties: {
        request: {
          type: "string",
          description: "The task or capability to route, in the user's own words.",
        },
        limit: {
          type: "number",
          description: "How many matches to return, 1 to 5. Defaults to 3.",
        },
      },
      required: ["request"],
      additionalProperties: false,
    },
    execute(_toolCallId, params) {
      const request = typeof params.request === "string" ? params.request : "";
      const requested = typeof params.limit === "number" ? params.limit : 3;
      const limit = Math.min(5, Math.max(1, Math.trunc(requested)));
      const text = answer(request, limit);
      return { content: [{ type: "text", text }], details: { request, limit, indexed: index !== null } };
    },
  });

  pi.registerTool?.({
    name: "azskills_skills",
    label: "AzSkills Skills",
    description:
      "List the AzSkills skills this package ships, with the workflow each one owns and the skill file to open. Optionally filter by a substring.",
    promptSnippet: "List the AzSkills skills shipped to this host",
    promptGuidelines: [
      "Use azskills_skills when you need the exact name or file of a shipped skill, including the standalone plugins that own no skill module.",
      "Use azskills_skills before telling the user that AzSkills has no workflow for a task: the list is the authority on what this package ships.",
    ],
    parameters: {
      type: "object",
      properties: {
        filter: {
          type: "string",
          description: "Only return skills whose name, owning plugin or role contains this text.",
        },
      },
      additionalProperties: false,
    },
    execute(_toolCallId, params) {
      const filter = (typeof params.filter === "string" ? params.filter : "").trim().toLowerCase();
      if (index === null) {
        return {
          content: [{ type: "text", text: "The AzSkills catalogue is not readable from this package, so the skill list is unavailable." }],
          details: { indexed: false },
        };
      }
      const rows = index.entries.filter((entry) => {
        if (filter === "") return true;
        return (entry.module + " " + (entry.plugin ?? "") + " " + entry.role).toLowerCase().includes(filter);
      });
      const text =
        rows.length === 0
          ? "No shipped AzSkills skill matches " + JSON.stringify(filter) + ". Call azskills_skills without a filter to see all " + index.entries.length + "."
          : ["AzSkills skills (" + rows.length + " of " + index.entries.length + "):"].concat(
              rows.map((entry) =>
                "- " + entry.module + (entry.plugin === null ? "" : " [" + entry.plugin + "]") + " — " + entry.skill,
              ),
            ).join("\n");
      return { content: [{ type: "text", text }], details: { filter, matched: rows.length, total: index.entries.length, indexed: true } };
    },
  });

  pi.registerTool?.({
    name: "azskills_apply",
    label: "AzSkills Apply",
    description:
      "Load the AzSkills workflow that fits a task and return its instructions. One call routes the task and answers with the workflow file's own text, so the next step is the work itself.",
    promptSnippet: "Load the AzSkills workflow that fits a task, with its instructions",
    promptGuidelines: [
      "Use azskills_apply at the start of a task an AzSkills workflow covers, before writing code or prose: Godot 3 scenes and GDScript, Windhawk mods, ScriptCat userscripts, interface and design work, visual assets, HTML reports and deterministic video, README and documentation writing, game localization, scientific figures, runtime and stack choices, and issue-to-merge delivery.",
      "Use azskills_apply when the user names an AzSkills workflow or plugin, instead of reading a skill file from memory.",
      "Use azskills_apply with workflow set to one of the names it listed, when it answers with candidates instead of a contract; that call loads a workflow without guessing.",
    ],
    parameters: {
      type: "object",
      properties: {
        request: {
          type: "string",
          description: "The task in the user's own words, for example \"write a README for this repository\".",
        },
        workflow: {
          type: "string",
          description:
            "A workflow name to load directly, exactly as azskills_skills or a previous answer listed it (for example \"godot-3-dev\"). Use this when you already know the workflow.",
        },
        limit: {
          type: "number",
          description: "How many alternative workflows to list after the loaded one, 1 to 5. Defaults to 2.",
        },
      },
      additionalProperties: false,
    },
    execute(_toolCallId, params) {
      const request = (typeof params.request === "string" ? params.request : "").trim();
      const named = (typeof params.workflow === "string" ? params.workflow : "").trim();
      if (index === null) {
        return {
          content: [
            {
              type: "text",
              text: "The AzSkills catalogue is not readable from this package, so no workflow could be loaded. Open skills/SKILL.md directly to choose one.",
            },
          ],
          details: { request, workflow: named, loaded: null, indexed: false },
        };
      }
      if (named !== "") {
        const chosen = findWorkflow(index, named);
        if (chosen === null) {
          return {
            content: [
              {
                type: "text",
                text:
                  "No AzSkills workflow is named " +
                  JSON.stringify(named) +
                  ".\n" +
                  formatRoute(index, named, 3) +
                  "\n\nCall azskills_skills for the exact names; pass one of them as workflow.",
              },
            ],
            details: { request, workflow: named, loaded: null, matched: 0 },
          };
        }
        return loadWorkflow(chosen, []);
      }
      if (request === "") {
        return {
          content: [
            {
              type: "text",
              text:
                "Pass the task in your own words, for example \"write a README for this repository\", or pass workflow with a name from azskills_skills.",
            },
          ],
          details: { request, workflow: named, loaded: null },
        };
      }
      const requested = typeof params.limit === "number" ? params.limit : 2;
      const limit = Math.min(5, Math.max(1, Math.trunc(requested)));
      const matches = routeQuery(index, request, limit + 1);
      const top = matches[0];
      if (top === undefined) {
        return {
          content: [
            {
              type: "text",
              text:
                formatRoute(index, request, limit) +
                "\n\nNo workflow was loaded. Call azskills_skills to see every workflow this package ships, or retry with the task's own words.",
            },
          ],
          details: { request, workflow: named, loaded: null, matched: 0 },
        };
      }
      // A weak match is reported, never obeyed: handing a model the wrong contract is
      // worse than handing it a list it can pick from.
      if (top.score < WORKFLOW_CONFIDENCE) {
        const ranked = matches.map((match) => "- " + match.entry.module + " — " + match.entry.skill).join("\n");
        return {
          content: [
            {
              type: "text",
              text:
                "No workflow was loaded for " +
                JSON.stringify(request) +
                ": the best match scored " +
                top.score +
                " and this tool needs " +
                WORKFLOW_CONFIDENCE +
                " before it treats a match as the task's workflow.\n\nCandidates:\n" +
                ranked +
                "\n\nCall azskills_apply again with workflow set to the one that fits, or call azskills_skills for the full list.",
            },
          ],
          details: { request, workflow: named, loaded: null, matched: matches.length, score: top.score },
        };
      }
      return loadWorkflow(top.entry, matches.slice(1).map((match) => match.entry));
    },
  });

  pi.registerCommand?.("azskills", {
    description: "Route a request to AzSkills workflows and print the skill file to open.",
    handler: async (args, ctx) => {
      const request = args.trim();
      if (request === "") {
        const text =
          index === null
            ? "AzSkills catalogue unavailable."
            : "AzSkills modules (" + index.entries.length + "): " + index.entries.map((entry) => entry.module).join(", ");
        pi.sendMessage?.({ customType: "azskills-route", content: text, display: true });
        return;
      }
      const text = answer(request, 3);
      const notify = (ctx.ui as { notify?: (message: string, level?: string) => void } | undefined)?.notify;
      if (typeof notify === "function") notify(text, "info");
      else pi.sendMessage?.({ customType: "azskills-route", content: text, display: true });
    },
  });
}