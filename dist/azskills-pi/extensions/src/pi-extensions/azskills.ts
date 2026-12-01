/*
 * Native Pi capabilities for AzSkills: a `azskills_route` tool and an
 * `/azskills` command.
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
import { buildRouteIndex, formatRoute } from "../routing-index.ts";
import type { PluginCatalogInput, RouteIndex, SkillCatalogInput } from "../routing-index.ts";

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
  sendMessage?(message: { customType: string; content: string; display?: boolean }): void;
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

export default function azskills(pi: PiNativeApi): void {
  const index = loadIndex();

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
      "Use azskills_route when the user asks which AzSkills skill or workflow fits a task, or when you need the plugin that owns a capability.",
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