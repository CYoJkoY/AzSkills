import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { attributionViolation, contributorViolation } from "../../../src/guards/attribution.ts";
import { auditHistory, type PolicyIO } from "./github-policy.ts";
import { readStdin } from "./hook-result.ts";

const io: PolicyIO = {
  read: (file) => readFile(file, "utf8"),
  git: (cwd, args) => execFileSync("git", [...args], { cwd, encoding: "utf8", timeout: 30000, stdio: ["ignore", "pipe", "pipe"] }).trim(),
};

export async function checkGitPublication(mode: string, input: string, cwd: string, runtime: PolicyIO = io): Promise<string | null> {
  if (mode === "commit-msg") {
    const violation = attributionViolation(await runtime.read(path.resolve(cwd, input)));
    if (violation !== null) return violation;
    for (const key of ["GIT_AUTHOR_IDENT", "GIT_COMMITTER_IDENT"]) {
      const identity = /^(.*?)\s*<([^>]+)>/.exec(runtime.git(cwd, ["var", key]));
      const violation = contributorViolation(identity?.[1] ?? "", identity?.[2] ?? "");
      if (violation !== null) return violation;
    }
    return null;
  }
  if (mode !== "pre-push") throw new Error("Expected commit-msg or pre-push.");
  for (const line of input.trim().split(/\r?\n/).filter(Boolean)) {
    const [, localSha = "", , remoteSha = ""] = line.split(/\s+/);
    if (!/^[a-f0-9]{40,64}$/i.test(localSha) || !/^[a-f0-9]{40,64}$/i.test(remoteSha)) throw new Error("Invalid push ref record.");
    if (/^0+$/.test(localSha)) continue;
    const range = /^0+$/.test(remoteSha) ? [localSha, "--not", "--remotes"] : [remoteSha + ".." + localSha];
    const violation = auditHistory(cwd, range, runtime);
    if (violation !== null) return violation;
  }
  return null;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const mode = process.argv[2] ?? "";
    const violation = await checkGitPublication(mode, mode === "commit-msg" ? process.argv[3] ?? "" : await readStdin(), process.cwd());
    if (violation !== null) {
      process.stderr.write(violation + "\n");
      process.exitCode = 1;
    }
  } catch {
    process.stderr.write("Publication blocked: unable to inspect commit message, contributor identity, or outgoing history.\n");
    process.exitCode = 1;
  }
}
