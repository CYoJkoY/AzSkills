import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { attributionViolation, contributorViolation } from "../../../src/guards/attribution.ts";
import { commandTokens, executableName, GITHUB_CLI_POLICY, githubRemoteViolation } from "../../../src/guards/github-remote.ts";
import { bashCommand, isShellTool, shellSegments } from "./guard.ts";
import { allow, context, emit, isRecord, permission, readStdin, type HookResult } from "./hook-result.ts";

export interface PolicyIO {
  readonly read: (file: string) => Promise<string>;
  readonly git: (cwd: string, args: readonly string[]) => string;
}

const defaultIO: PolicyIO = {
  read: (file) => readFile(file, "utf8"),
  git: (cwd, args) => execFileSync("git", [...args], { cwd, encoding: "utf8", timeout: 30000, stdio: ["ignore", "pipe", "pipe"] }).trim(),
};

function option(tokens: readonly string[], names: readonly string[]): string | null {
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index] ?? "";
    if (names.includes(token)) return tokens[index + 1] ?? "";
    for (const name of names) if (token.startsWith(name + "=")) return token.slice(name.length + 1);
  }
  return null;
}

export function auditHistory(cwd: string, args: readonly string[], io: PolicyIO): string | null {
  const records = io.git(cwd, ["log", "--format=%an%x00%ae%x00%cn%x00%ce%x00%B%x00%x1e", ...args]);
  for (const record of records.split("\x1e").filter((entry) => entry.trim())) {
    const [author = "", authorEmail = "", committer = "", committerEmail = "", message = ""] = record.trimStart().split("\0");
    const violation = contributorViolation(author, authorEmail) ?? contributorViolation(committer, committerEmail) ?? attributionViolation(message);
    if (violation !== null) return violation;
  }
  return null;
}

const MERGE_MODES = ["--squash", "--merge", "--rebase"];

export function mergeModeViolation(tokens: readonly string[]): string | null {
  const head = executableName(tokens[0] ?? "");
  const isPullMergeApi = head === "gh" && tokens.includes("api") && tokens.some((token) => /\/pulls\/\d+\/merge(?:\?|$)/.test(token));
  if (isPullMergeApi) {
    const method = option(tokens, ["-X", "--method"]);
    if (method === null || method.toUpperCase() === "GET") return null;
    const mergeMethod = option(tokens, ["-f", "-F", "--field", "--raw-field"]);
    if (mergeMethod?.toLowerCase() === "merge_method=squash") return null;
    return "GitHub API pull request merges must explicitly set 'merge_method=squash'; merge commits and rebase merges pollute the base branch with intermediate commits.";
  }
  const gitCommandIndex = head === "git" ? tokens.findIndex((token, index) => index > 0 && ["add", "branch", "checkout", "cherry-pick", "commit", "fetch", "log", "merge", "pull", "push", "rebase", "reset", "revert", "show", "switch", "tag"].includes(token)) : -1;
  const mergeIndex = head === "git"
    ? tokens[gitCommandIndex] === "merge" ? gitCommandIndex : -1
    : head === "gh" ? tokens.findIndex((token, index) => index > 0 && ["pr", "pull-request"].includes(tokens[index - 1] ?? "") && token === "merge") : -1;
  if (mergeIndex === -1) return null;
  const args = tokens.slice(mergeIndex + 1);
  const modes = args.filter((arg) => MERGE_MODES.includes(arg));
  if (modes.includes("--merge") || modes.includes("--rebase") || args.includes("--edit")) {
    return "Non-squash merges are blocked. Merge with 'gh pr merge N --squash' or 'git merge --squash', because a merge commit or rebase merge pollutes the base branch with unreadable intermediate commits.";
  }
  if (modes.includes("--squash")) return null;
  if (args.includes("-i") || args.includes("--interactive")) return null;
  if (["--abort", "--quit", "--continue"].some((flag) => args.includes(flag))) return null;
  return "An explicit squash merge is required. Use 'gh pr merge N --squash' (or 'git merge --squash') so the base branch keeps one readable commit per change.";
}

async function shellViolation(command: string, initialCwd: string, io: PolicyIO): Promise<string | null> {
  let cwd = initialCwd;
  for (const segment of shellSegments(command)) {
    const tokens = commandTokens(segment);
    const head = executableName(tokens[0] ?? "");
    if (["cd", "pushd", "set-location"].includes(head)) {
      const target = tokens.slice(1).find((token) => !token.startsWith("-"));
      if (target) cwd = path.resolve(cwd, target);
      continue;
    }
    if (["pwsh", "powershell"].includes(head)) {
      const nested = option(tokens, ["-Command", "-command", "-c"]);
      if (nested !== null) {
        const violation = await shellViolation(nested, cwd, io);
        if (violation !== null) return violation;
      }
    }
    if (head !== "git" && head !== "gh") continue;
    const gitIndex = tokens.findIndex((token, index) => index > 0 && ["commit", "push", "merge"].includes(token));
    const gitCwd = head === "git" ? option(tokens.slice(0, gitIndex === -1 ? undefined : gitIndex), ["-C"]) : null;
    const targetCwd = gitCwd === null ? cwd : path.resolve(cwd, gitCwd);
    const gitSubcommand = head === "git" ? tokens.find((token) => ["commit", "push", "merge"].includes(token)) : undefined;
    const ghWrite = head === "gh" && (tokens.some((token) => ["create", "edit", "comment", "review", "merge"].includes(token))
      || tokens.includes("api") && tokens.some((token) => ["-f", "-F", "--field", "--raw-field", "--input", "-X", "--method"].includes(token) || /^(?:--(?:field|raw-field|input|method)|-[fFX])=/.test(token)));
    if (head === "git" && /core\.hooksPath/i.test(segment) && !tokens.includes("--get")) {
      return "Changing the active publication hooks from an agent tool call is blocked. Keep attribution enforcement enabled.";
    }
    const mergeViolation = mergeModeViolation(tokens);
    if (mergeViolation !== null) return mergeViolation;
    if (gitSubcommand === undefined && !ghWrite) continue;
    if (tokens.includes("--no-verify") || tokens.includes("-n") && gitSubcommand === "commit") {
      return "Bypassing publication hooks is blocked. Keep commit and push attribution checks enabled.";
    }
    const inlineViolation = attributionViolation(segment);
    if (inlineViolation !== null) return inlineViolation;
    for (const flag of ["-m", "--message", "--title", "--body", "--subject"]) {
      const value = option(tokens, [flag]);
      if (value !== null && /\$|`/.test(value)) return "Dynamic publication text cannot be inspected before execution. Use a readable metadata file or literal text instead.";
    }
    if (tokens.includes("api") && tokens.some((token) => /^(?:title|body|message)=.*\$/.test(token))) {
      return "Dynamic API publication text cannot be inspected. Use gh api --input with a readable JSON file instead.";
    }
    for (const flag of head === "git" ? ["-F", "--file", "-t", "--template"] : tokens.includes("api") ? ["--input"] : ["-F", "--body-file"]) {
      const file = option(tokens, [flag]);
      if (file === null) continue;
      if (file === "-" || /[$<>]/.test(file)) return "Publication metadata must use a readable file or inline text so attribution can be checked; stdin/dynamic paths are blocked.";
      const violation = attributionViolation(await io.read(path.resolve(targetCwd, file)));
      if (violation !== null) return violation;
    }
    if (gitSubcommand === "commit" || gitSubcommand === "merge") {
      const identity = option(tokens, ["--author"]);
      if (identity !== null && /codex|openai|\[bot\]|\b(?:ai|bot|assistant)\b/i.test(identity)) return "Automated Git author overrides are blocked.";
      for (const identityKey of ["GIT_AUTHOR_IDENT", "GIT_COMMITTER_IDENT"]) {
        const resolved = io.git(targetCwd, ["var", identityKey]);
        const match = /^(.*?)\s*<([^>]+)>/.exec(resolved);
        const violation = contributorViolation(match?.[1] ?? "", match?.[2] ?? "");
        if (violation !== null) return violation;
      }
      for (const flag of ["-C", "-c", "--reuse-message", "--reedit-message"]) {
        const subTokens = tokens.slice(tokens.indexOf(gitSubcommand) + 1);
        const ref = option(subTokens, [flag]);
        if (ref !== null) {
          const violation = auditHistory(targetCwd, ["-1", ref], io);
          if (violation !== null) return violation;
        }
      }
      if (tokens.includes("--amend")) {
        const violation = auditHistory(targetCwd, ["-1", "HEAD"], io);
        if (violation !== null) return violation;
      }
    }
    if (gitSubcommand === "push") {
      const violation = auditHistory(targetCwd, ["--branches", "--tags", "--not", "--remotes"], io);
      if (violation !== null) return violation;
    }
  }
  return null;
}

export async function githubPolicyStep(raw: string, io: PolicyIO = defaultIO): Promise<HookResult> {
  let input: unknown;
  try { input = JSON.parse(raw); } catch { return allow(); }
  if (!isRecord(input)) return allow();
  const event = String(input.hook_event_name ?? "");
  if (["SessionStart", "UserPromptSubmit", "SubagentStart"].includes(event)) return context(event, GITHUB_CLI_POLICY);
  if (event !== "PreToolUse") return allow();
  const toolName = String(input.tool_name ?? "");
  const toolInput = input.tool_input;
  if (/parallel$/i.test(toolName) && isRecord(toolInput) && Array.isArray(toolInput.tool_uses)) {
    for (const call of toolInput.tool_uses) {
      if (!isRecord(call)) continue;
      const result = await githubPolicyStep(JSON.stringify({ ...input, tool_name: call.recipient_name, tool_input: call.parameters }), io);
      const output = result.stdout?.hookSpecificOutput;
      if (isRecord(output) && output.permissionDecision === "deny") return result;
    }
  }
  let violation = githubRemoteViolation(toolName, toolInput);
  if (violation === null && isShellTool(toolName)) {
    try {
      const toolCwd = isRecord(toolInput) && typeof toolInput.workdir === "string" ? toolInput.workdir : input.cwd;
      violation = await shellViolation(bashCommand(toolInput), typeof toolCwd === "string" ? toolCwd : process.cwd(), io);
    } catch {
      violation = "Publication blocked because attribution metadata could not be inspected. Fix the readable message file or Git identity/history, then retry.";
    }
  }
  return violation === null ? allow() : permission("PreToolUse", "deny", violation);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) emit(await githubPolicyStep(await readStdin()));
