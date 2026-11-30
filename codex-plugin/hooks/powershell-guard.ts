#!/usr/bin/env node
/*
 * PreToolUse guard that keeps Windows terminal work on PowerShell 7.
 *
 * The Taste recipe says terminal work uses PowerShell 7 and never switches to
 * cmd, bash, sh, WSL, Git Bash, or Windows PowerShell 5.1 mid-task. Prose is
 * advisory, and the failure it prevents is concrete: a nested interpreter
 * changes quoting, path separators, and error semantics, so the same command
 * succeeds once and then fails on the next call. This guard turns the rule into
 * a block on the shell tools themselves.
 *
 * It allows the host shell names `powershell` and `pwsh`: Codex runs a
 * `powershell` tool through pwsh 7 on this host, so the hint names the family
 * rather than a version. Nested `powershell.exe` is blocked, because that is
 * the Windows PowerShell 5.1 binary the rule forbids.
 *
 * It ignores every non-shell tool and fails open: unparseable input, an
 * unknown event, or a non-Windows platform is allowed so the plugin never
 * breaks an unrelated turn.
 *
 * `AZSKILLS_POWERSHELL_GUARD_PLATFORM` pins the platform for the test suite,
 * so the Windows rules are asserted on every CI runner, not only on Windows.
 */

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

/** Interpreters this plugin never runs, mapped to the label used in the denial. */
const BLOCKED_INTERPRETERS: ReadonlyMap<string, string> = new Map([
  ["cmd", "cmd.exe"],
  ["bash", "bash"],
  ["sh", "sh"],
  ["zsh", "zsh"],
  ["fish", "fish"],
  ["dash", "dash"],
  ["ksh", "ksh"],
  ["csh", "csh"],
  ["tcsh", "tcsh"],
  ["wsl", "WSL"],
  ["powershell", "Windows PowerShell 5.1"],
]);

/** Shell hints a host may pass beside the command. `powershell` is the pwsh 7 host here. */
const BLOCKED_SHELL_HINTS: ReadonlyMap<string, string> = new Map([
  ["cmd", "cmd.exe"],
  ["cmd.exe", "cmd.exe"],
  ["bat", "cmd.exe"],
  ["batch", "cmd.exe"],
  ["bash", "bash"],
  ["sh", "sh"],
  ["zsh", "zsh"],
  ["fish", "fish"],
  ["dash", "dash"],
  ["ksh", "ksh"],
  ["wsl", "WSL"],
  ["wsl.exe", "WSL"],
  ["git-bash", "Git Bash"],
  ["gitbash", "Git Bash"],
  ["mingw", "Git Bash"],
  ["cygwin", "Git Bash"],
  ["powershell.exe", "Windows PowerShell 5.1"],
]);

/** Tokens after which an interpreter name is still a call, not an argument. */
const CALL_POSITION = new Set([
  "&",
  ".",
  "&&",
  "||",
  "|",
  ";",
  "start-process",
  "-filepath",
  "start",
  "npx",
  "pnpx",
  "bunx",
  "sudo",
  "env",
  "time",
  "xargs",
]);

/** Flags whose value is itself a command string the interpreter then runs. */
const COMMAND_STRING_FLAGS = new Set([
  "-command",
  "-c",
  "-ce",
  "-ec",
  "/c",
  "/k",
  "-argumentlist",
  "-scriptblock",
  "iex",
  "invoke-expression",
]);

const PLATFORM = process.env.AZSKILLS_POWERSHELL_GUARD_PLATFORM ?? process.platform;

function out(value: unknown): void {
  process.stdout.write(JSON.stringify(value));
}

function allow(): void {
  out({ continue: true });
}

function deny(reason: string): void {
  out({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: reason,
    },
  });
}

function blockReason(label: string): string {
  return (
    "Blocked " +
    label +
    ": Windows terminal work runs in PowerShell 7. Use PowerShell cmdlets (for example `Get-ChildItem` instead of `dir`, `Remove-Item` instead of `del`) and, when a nested shell is truly required, spawn `pwsh -NoLogo -NoProfile -Command \"...\"`. Switching interpreter mid-task changes quoting, paths, and error semantics, which is what makes the next command fail."
  );
}

function parseEvent(raw: string): Record<string, unknown> {
  if (!raw.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function normalizeTool(name: string): string {
  const lower = name.trim().toLowerCase().replace(/^mcp__[a-z0-9_]+__/, "");
  const dot = lower.lastIndexOf(".");
  return dot === -1 ? lower : lower.slice(dot + 1);
}

function asRecord(value: unknown): Record<string, unknown> | null {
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
}

function commandText(input: Record<string, unknown> | null): string {
  if (input === null) return "";
  const value = input.command ?? input.input ?? input.cmd;
  return typeof value === "string" ? value : "";
}

function shellHint(input: Record<string, unknown> | null): string {
  if (input === null) return "";
  for (const key of ["shell", "interpreter", "default_shell", "defaultShell"]) {
    const value = input[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim().toLowerCase();
  }
  return "";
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

/** Windows PowerShell 5.1, detected by its install path even when renamed. */
const WINDOWS_POWERSHELL_PATH = /\\windowspowershell\\v1\.0\\/i;
/** Git Bash and its MSYS tools, whose `sh` semantics differ from PowerShell. */
const GIT_BASH_PATH = /\\git\\(?:usr\\bin|bin)\\/i;
/** The variable that expands to cmd.exe, which hides the interpreter from a token scan. */
const COMSPEC = new Set(["%comspec%", "$env:comspec", "${env:comspec}", "$comspec"]);

function interpreterLabel(token: string, path: string): string | null {
  if (COMSPEC.has(token.toLowerCase())) return "cmd.exe";
  if (WINDOWS_POWERSHELL_PATH.test(path)) return "Windows PowerShell 5.1";
  if (GIT_BASH_PATH.test(path)) return "Git Bash";
  return BLOCKED_INTERPRETERS.get(baseName(token)) ?? null;
}

function reasonForSegment(segment: string, depth: number): string | null {
  const tokens = shellTokens(segment);
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index] ?? "";
    const previous = index === 0 ? "" : (tokens[index - 1] ?? "").toLowerCase();
    const called = index === 0 || CALL_POSITION.has(previous) || CALL_POSITION.has(baseName(previous));
    if (called) {
      const label = interpreterLabel(token, token);
      if (label !== null) return blockReason(label);
    }
    if (depth < 2 && COMMAND_STRING_FLAGS.has(previous)) {
      const nested = reasonForCommand(token, depth + 1);
      if (nested !== null) return nested;
    }
  }
  return null;
}

function reasonForCommand(command: string, depth = 0): string | null {
  for (const segment of shellSegments(command)) {
    const reason = reasonForSegment(segment, depth);
    if (reason !== null) return reason;
  }
  return null;
}

let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  raw += String(chunk);
});
process.stdin.on("end", () => {
  const event = parseEvent(raw);
  if (event.hook_event_name !== "PreToolUse") {
    allow();
    return;
  }
  const toolName = typeof event.tool_name === "string" ? event.tool_name : "";
  if (!SHELL_TOOLS.has(normalizeTool(toolName))) {
    allow();
    return;
  }
  if (PLATFORM !== "win32") {
    allow();
    return;
  }
  const input = asRecord(event.tool_input);
  const hint = shellHint(input);
  const hinted = BLOCKED_SHELL_HINTS.get(hint);
  if (hinted !== undefined) {
    deny(blockReason(hinted));
    return;
  }
  const reason = reasonForCommand(commandText(input));
  if (reason === null) allow();
  else deny(reason);
});
