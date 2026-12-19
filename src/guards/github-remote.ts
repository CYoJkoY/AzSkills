import { bashCommand, isShellTool, shellSegments, shellTokens } from "../../plugins/codex-plugin/hooks/guard.ts";

export const GITHUB_CLI_POLICY = "GitHub remote operations must use gh CLI for API operations (including gh api) and git for repository transport. Never use GitHub MCP/connectors, browser automation, direct HTTP clients, or custom API scripts as alternatives. Pull requests must merge with a squash merge (gh pr merge --squash, git merge --squash), never a merge commit or rebase merge, so the base branch keeps one readable commit per change instead of a long chain of work-in-progress commits. Do not add Codex/AI signatures, co-author trailers, generated-by footers, or automated author/committer identities to commits, issues, pull requests, comments, reviews, or merge messages. Preserve human credit and required third-party license notices. If gh/git is unavailable or authentication fails, report the blocker instead of switching transports.";

const GITHUB_HOST = /(?:https?:\/\/|git@|\b)(?:[\w.-]+\.)?(?:github\.com|githubusercontent\.com)(?=[:/\s"']|$)/i;
const NETWORK_CLIENT = /\b(?:curl|wget|invoke-webrequest|invoke-restmethod|iwr|irm|httpie|fetch|requests|https?\.request|https?\.get|urlopen|webclient|downloadstring|httpclient|navigate|goto)\b/i;

export function executableName(value: string): string {
  const leaf = value.split(/[\\/]/).pop() ?? value;
  return leaf.toLowerCase().replace(/\.(?:exe|cmd|bat|ps1)$/, "");
}

export function commandTokens(segment: string): string[] {
  const tokens = shellTokens(segment);
  while (["&", ".", "rtk", "bypass"].includes((tokens[0] ?? "").toLowerCase())) tokens.shift();
  return tokens;
}

export function githubRemoteViolation(toolName: string, input: unknown): string | null {
  if (/(?:^|[_.])github(?:[_.]|$)/i.test(toolName)) {
    return "GitHub connector access is blocked. Use gh CLI (gh api included) and git instead.";
  }
  if (isShellTool(toolName)) {
    for (const segment of shellSegments(bashCommand(input))) {
      const tokens = commandTokens(segment);
      const head = executableName(tokens[0] ?? "");
      if (head === "git" || head === "gh") continue;
      if (GITHUB_HOST.test(segment) && NETWORK_CLIENT.test(segment)) {
        return "Direct GitHub HTTP access is blocked. Use gh api or git instead.";
      }
      if (["pwsh", "powershell"].includes(head)) {
        const index = tokens.findIndex((token) => ["-command", "-c"].includes(token.toLowerCase()));
        if (index !== -1) {
          const violation = githubRemoteViolation("exec_command", { command: tokens.slice(index + 1).join(" ") });
          if (violation !== null) return violation;
        }
      }
    }
    return null;
  }
  if (/(?:browser|cua|computer|web|http|fetch|request|node_repl|execute|evaluate)/i.test(toolName) && GITHUB_HOST.test(JSON.stringify(input) ?? "")) {
    return "GitHub browser/HTTP access is blocked. Use gh CLI and git instead.";
  }
  return null;
}
