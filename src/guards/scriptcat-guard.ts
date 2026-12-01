/*
 * Host-neutral PreToolUse discipline for the sctl CLI and the `scriptcat` MCP
 * server.
 *
 * The sctl Skill describes safest practice in prose, but prose is advisory:
 * an agent can still run `sctl serve` in the background, wipe browsing data, or
 * act on whatever tab happens to be focused. This module turns the three rules
 * that actually protect the user into a hard decision, so a misread prompt
 * cannot redirect them:
 *
 *   1. Never start or install the daemon/service from inside an agent turn.
 *   2. Destructive commands need an explicit `--yes` the user actually asked for.
 *   3. `page`, `debug` and `cdp send` must name a tab with `--tab`.
 *
 * `sctl mcp` exposes the same API as MCP tools, where the same three rules
 * become: the MCP process never starts the daemon (nothing to block), a
 * destructive tool needs `confirm: true`, and `page_*`, `debug_*` and
 * `cdp_send` need a `tabId`. Rule 1 therefore has no MCP counterpart, and
 * `debug_status` is exempt from rule 3 because listing attached tabs is how the
 * agent discovers an id in the first place.
 *
 * It only acts on shell tools and on tools of the `scriptcat` MCP server,
 * ignores everything else, and fails open: an unparseable event is allowed so
 * the plugin never breaks an unrelated turn.
 *
 * The rule has one implementation, shared by the Codex hook shell and the Pi
 * extension, so the two hosts cannot drift. This module holds no I/O: no stdin,
 * no stdout, no child process, and no `process` access. The caller passes the
 * tool name and the tool input it already parsed.
 */

/** A host-neutral verdict: either the call proceeds, or it is refused with a reason. */
export interface GuardDecision {
  readonly kind: "allow" | "deny";
  /** Present only when `kind` is `deny`; safe to show to the model. */
  readonly reason?: string;
}

export const ALLOW: GuardDecision = { kind: "allow" };

export function deny(reason: string): GuardDecision {
  return { kind: "deny", reason };
}

const SHELL_TOOLS = new Set([
  "bash",
  "shell",
  "local_shell",
  "exec_command",
  "run_command",
  "run_shell",
  "terminal",
  "powershell",
  "pwsh",
]);

const WRAPPERS = new Set(["&", "npx", "pnpx", "bunx", "sudo", "env", "time"]);

const BOOLEAN_FLAGS = new Set([
  "--yes",
  "--help",
  "-h",
  "-?",
  "--background",
  "--json",
  "--all",
  "--force",
  "--pinned",
  "--active",
  "--online",
  "--offline",
  "-q",
  "--quiet",
  "-v",
  "--verbose",
  "--no-wait",
  "--detached",
  "--keep",
  "--raw",
  "--dry-run",
]);

function normalizeTool(name: string): string {
  const lower = name.trim().toLowerCase().replace(/^mcp__[a-z0-9_]+__/, "");
  const dot = lower.lastIndexOf(".");
  return dot === -1 ? lower : lower.slice(dot + 1);
}

function isShellTool(name: string): boolean {
  return SHELL_TOOLS.has(normalizeTool(name));
}

function bashCommand(input: unknown): string {
  if (typeof input !== "object" || input === null) return "";
  const record = input as Record<string, unknown>;
  const value = record.command ?? record.input ?? record.cmd;
  return typeof value === "string" ? value : "";
}

/** Split a command into simple segments, respecting quotes. */
function shellSegments(command: string): string[] {
  const segments: string[] = [];
  let current = "";
  let quote: string | null = null;
  for (let index = 0; index < command.length; index += 1) {
    const char = command[index] ?? "";
    if (quote !== null) {
      current += char;
      if (char === "\\" && index + 1 < command.length && quote === '"') {
        index += 1;
        current += command[index] ?? "";
      } else if (char === quote) {
        quote = null;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }
    const next = command[index + 1] ?? "";
    if ((char === "&" && next === "&") || (char === "|" && next === "|")) {
      segments.push(current);
      current = "";
      index += 1;
      continue;
    }
    if (char === ";" || char === "|" || char === "\n" || char === "\r") {
      segments.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  segments.push(current);
  return segments;
}

/** Split one segment into tokens, dropping grouping quotes. */
function shellTokens(segment: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quote: string | null = null;
  let started = false;
  for (let index = 0; index < segment.length; index += 1) {
    const char = segment[index] ?? "";
    if (quote !== null) {
      if (char === quote) quote = null;
      else current += char;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      started = true;
      continue;
    }
    if (char === " " || char === "\t" || char === "\n" || char === "\r") {
      if (started) {
        tokens.push(current);
        current = "";
        started = false;
      }
      continue;
    }
    current += char;
    started = true;
  }
  if (started) tokens.push(current);
  return tokens;
}

function baseName(token: string): string {
  const slash = Math.max(token.lastIndexOf("/"), token.lastIndexOf("\\"));
  const leaf = slash === -1 ? token : token.slice(slash + 1);
  return leaf.toLowerCase().replace(/\.(exe|cmd|bat)$/, "");
}

/** Index of the `sctl` executable in a segment, or -1 when it is not a sctl call. */
function sctlIndex(tokens: string[]): number {
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index] ?? "";
    const base = baseName(token);
    if (base === "sctl") return index;
    if (WRAPPERS.has(base) || WRAPPERS.has(token.toLowerCase())) continue;
    if (token.startsWith("-") || /^[A-Za-z_][A-Za-z0-9_]*=/.test(token)) continue;
    return -1;
  }
  return -1;
}

/** Positional arguments, with flags and their values removed. */
function positionals(args: string[]): string[] {
  const values: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index] ?? "";
    if (token.startsWith("-")) {
      if (token.includes("=")) continue;
      if (BOOLEAN_FLAGS.has(token.toLowerCase())) continue;
      index += 1;
      continue;
    }
    values.push(token);
  }
  return values;
}

const hasFlag = (args: string[], ...names: string[]): boolean =>
  args.some((token) => {
    const lower = token.toLowerCase();
    return names.some((name) => lower === name || lower.startsWith(name + "="));
  });

const asRecord = (value: unknown): Record<string, unknown> | null => {
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
};

/** Server names that belong to this plugin, including host-side prefixes. */
const MCP_SERVER = /^scriptcat(?:$|[-_.])/;

/** The bare tool name of a `mcp__<server>__<tool>` call, or null for anything else. */
function mcpToolName(name: string): string | null {
  const match = /^mcp__([A-Za-z0-9_.-]+?)(?:__|\.)([A-Za-z0-9_]+)$/.exec(name.trim().toLowerCase());
  if (match === null) return null;
  const server = (match[1] ?? "").toLowerCase();
  return MCP_SERVER.test(server) ? (match[2] ?? "") : null;
}

const hasTabId = (input: Record<string, unknown> | null): boolean => {
  if (input === null) return false;
  for (const key of ["tabId", "tab_id", "tab"]) {
    const value = input[key];
    if (typeof value === "number" && Number.isFinite(value)) return true;
    if (typeof value === "string" && value.trim() !== "") return true;
  }
  return false;
};

const DESTRUCTIVE: ReadonlyArray<readonly [string, ReadonlySet<string>]> = [
  ["history", new Set(["rm", "clear"])],
  ["browsing-data", new Set(["clear"])],
  ["cookies", new Set(["rm", "clear"])],
  ["downloads", new Set(["cancel", "erase", "delete-file"])],
  ["reading-list", new Set(["rm"])],
  ["extensions", new Set(["disable"])],
];

/** Returns a deny reason for one shell segment, or null to allow it. */
function reasonForSegment(segment: string): string | null {
  const tokens = shellTokens(segment);
  const start = sctlIndex(tokens);
  if (start === -1) return null;
  const args = tokens.slice(start + 1);
  const words = positionals(args);
  const group = (words[0] ?? "").toLowerCase();
  const verb = (words[1] ?? "").toLowerCase();

  // 1. Do not start or install the daemon or its service.
  if (group === "serve") {
    return "Starting `sctl serve` from an agent turn dies with the session and can fight the user's own daemon for the port. Ask the user to start it (or run `sctl service start` themselves).";
  }
  if (group === "service" && ["install", "start", "restart", "enable"].includes(verb)) {
    return "Installing or starting the sctl service changes the user's machine and should be done by the user. Ask them to run `sctl service " + verb + "` themselves.";
  }

  // 2. Destructive commands need an explicit `--yes`.
  for (const pair of DESTRUCTIVE) {
    if (pair[0] === group && pair[1].has(verb) && !hasFlag(args, "--yes")) {
      return "`sctl " + group + " " + verb + "` is destructive and has no undo. Confirm with the user what will be removed, then add `--yes` only when they asked for it.";
    }
  }

  // 3. Page, debug and cdp send must pin a tab. `--help` is always allowed.
  const targetsTab = group === "page" || group === "debug" || (group === "cdp" && verb === "send");
  if (targetsTab && !hasFlag(args, "--help", "-h", "-?") && !hasFlag(args, "--tab")) {
    return "`sctl " + group + (verb ? " " + verb : "") + "` must pass `--tab <id>` so it acts on the tab the user meant, not whichever tab is focused. Get the id once with `sctl tabs list -o json` or `sctl tabs open <url> --background -o json`.";
  }

  return null;
}

function reasonForCommand(command: string): string | null {
  for (const segment of shellSegments(command)) {
    const reason = reasonForSegment(segment);
    if (reason !== null) return reason;
  }
  return null;
}

/** MCP tools whose destructive `action` needs `confirm: true`. */
const MCP_DESTRUCTIVE: ReadonlyArray<readonly [string, ReadonlySet<string>]> = [
  ["reading_list", new Set(["rm"])],
  ["history", new Set(["rm", "clear"])],
  ["browsing_data", new Set(["clear"])],
  ["downloads", new Set(["cancel", "erase", "delete-file"])],
  ["cookies", new Set(["rm", "clear"])],
  ["extensions", new Set(["disable"])],
];

/** Returns a deny reason for one `scriptcat` MCP tool call, or null to allow it. */
function reasonForMcpTool(tool: string, input: Record<string, unknown> | null): string | null {
  // 2. Destructive tools need `confirm: true`, the MCP form of `--yes`.
  const action = input !== null && typeof input.action === "string" ? input.action.toLowerCase() : "";
  for (const pair of MCP_DESTRUCTIVE) {
    const confirmed = input !== null && input.confirm === true;
    if (pair[0] === tool && pair[1].has(action) && !confirmed) {
      return "`" + tool + "` with action `" + action + "` is destructive and has no undo. Confirm with the user what will be removed, then pass `confirm: true` only when they asked for it.";
    }
  }

  // 3. Page, debug and cdp_send tools must name a tab. `debug_status` is the
  //    discovery call, so requiring a tab there would be circular.
  const targetsTab = tool.startsWith("page_")
    || (tool.startsWith("debug_") && tool !== "debug_status")
    || tool === "cdp_send";
  if (targetsTab && !hasTabId(input)) {
    return "`" + tool + "` must pass `tabId` so it acts on the tab the user meant, not whichever tab is focused. Get the id once with `tabs_list` or `tabs_open`, which returns it.";
  }

  return null;
}

/** A tool call as either host can describe it. */
export interface ToolCall {
  /** Tool name exactly as the host reports it, before normalization. */
  readonly toolName: string;
  /** The tool input, either a record or a JSON string the host passed through. */
  readonly input?: unknown;
}

/**
 * Judge one tool call.
 *
 * Only shell tools and tools of the `scriptcat` MCP server are governed;
 * anything else is allowed, so the rule never breaks an unrelated turn.
 */
export function guardScriptcatCall(call: ToolCall): GuardDecision {
  const mcpTool = mcpToolName(call.toolName);
  if (mcpTool !== null) {
    const mcpReason = reasonForMcpTool(mcpTool, asRecord(call.input));
    return mcpReason === null ? ALLOW : deny(mcpReason);
  }
  if (!isShellTool(call.toolName)) return ALLOW;
  const reason = reasonForCommand(bashCommand(call.input));
  return reason === null ? ALLOW : deny(reason);
}