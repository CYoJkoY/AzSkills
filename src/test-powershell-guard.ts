import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const guard = path.join(root, "plugins/codex-plugin/hooks/powershell-guard.ts");

interface HookOutput {
  continue?: boolean;
  hookSpecificOutput?: {
    hookEventName?: string;
    permissionDecision?: string;
    permissionDecisionReason?: string;
  };
}

function runGuard(toolInput: unknown, toolName = "exec_command", platform = "win32"): HookOutput {
  const result = spawnSync(process.execPath, [guard], {
    cwd: root,
    encoding: "utf8",
    timeout: 30000,
    input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: toolName, tool_input: toolInput }),
    env: { ...process.env, AZSKILLS_POWERSHELL_GUARD_PLATFORM: platform },
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout.trim() === "" ? "{}" : result.stdout.trim()) as HookOutput;
}

function runCommand(command: string, toolName = "exec_command"): HookOutput {
  return runGuard({ command, shell: "powershell" }, toolName);
}

function runRawGuard(input: string, platform = "win32"): HookOutput {
  const result = spawnSync(process.execPath, [guard], {
    cwd: root,
    encoding: "utf8",
    timeout: 30000,
    input,
    env: { ...process.env, AZSKILLS_POWERSHELL_GUARD_PLATFORM: platform },
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout.trim() === "" ? "{}" : result.stdout.trim()) as HookOutput;
}

function assertAllowed(output: HookOutput): void {
  assert.equal(output.continue, true, "expected the command to be allowed");
  assert.equal(output.hookSpecificOutput, undefined, "an allow must not carry a decision");
}

function assertDenied(output: HookOutput, pattern: RegExp): void {
  assert.equal(output.hookSpecificOutput?.hookEventName, "PreToolUse");
  assert.equal(output.hookSpecificOutput?.permissionDecision, "deny");
  assert.match(output.hookSpecificOutput?.permissionDecisionReason ?? "", pattern);
}

// PowerShell 7 work, plain commands, and ordinary tool calls pass untouched.
assertAllowed(runCommand("Get-ChildItem -Force"));
assertAllowed(runCommand("pwsh -NoLogo -NoProfile -Command \"Get-ChildItem\""));
assertAllowed(runCommand("Get-Content -Raw README.md | Select-Object -First 5"));
assertAllowed(runCommand("git status --short"));
assertAllowed(runCommand("node --version"));
assertAllowed(runCommand("npm run check"));
assertAllowed(runCommand("Get-Help powershell"));
assertAllowed(runCommand("Get-Command sh -ErrorAction SilentlyContinue"));
assertAllowed(runCommand("git commit -m \"fix cmd /c handling\""));
assertAllowed(runGuard({ command: "git status", shell: "pwsh" }));
assertAllowed(runGuard({ command: "git status", shell: "powershell" }));
assertAllowed(runGuard({ command: "Get-ChildItem" }, "Bash"));
assertAllowed(runGuard({ command: "Get-ChildItem" }, "shell"));
assertAllowed(runGuard({ command: "Get-ChildItem" }, "local_shell"));
assertAllowed(runGuard({ command: "Get-ChildItem" }, "powershell"));

// Other interpreters are blocked at the command position.
assertDenied(runCommand("cmd /c dir"), /cmd\.exe/);
assertDenied(runCommand("cmd.exe /c echo hi"), /cmd\.exe/);
assertDenied(runCommand("C:\\Windows\\System32\\cmd.exe /c dir"), /cmd\.exe/);
assertDenied(runCommand("%ComSpec% /c dir"), /cmd\.exe/);
assertDenied(runCommand("bash -c \"ls\""), /bash/);
assertDenied(runCommand("sh -c \"ls\""), /sh/);
assertDenied(runCommand("zsh -c \"ls\""), /zsh/);
assertDenied(runCommand("wsl ls"), /WSL/);
assertDenied(runCommand("wsl.exe -e bash -lc ls"), /WSL/);
assertDenied(runCommand("powershell.exe -Command Get-ChildItem"), /Windows PowerShell 5\.1/);
assertDenied(runCommand("powershell -NoProfile -Command \"Get-ChildItem\""), /Windows PowerShell 5\.1/);
assertDenied(runCommand("& \"C:\\Program Files\\Git\\bin\\bash.exe\" -c ls"), /Git Bash/);
assertDenied(runCommand("Start-Process cmd -ArgumentList '/c dir'"), /cmd\.exe/);
assertDenied(runCommand("git status && bash -c ls"), /bash/);
assertDenied(runCommand("Get-ChildItem; cmd /c dir"), /cmd\.exe/);

// Nested interpreters inside a PowerShell command string are blocked too.
assertDenied(runCommand("pwsh -NoLogo -NoProfile -Command \"cmd /c dir\""), /cmd\.exe/);
assertDenied(runCommand("pwsh -Command 'bash -c ls'"), /bash/);

// A shell hint naming another interpreter is blocked even for a harmless command.
assertDenied(runGuard({ command: "Get-ChildItem", shell: "cmd" }, "exec_command"), /cmd\.exe/);
assertDenied(runGuard({ command: "Get-ChildItem", shell: "bash" }, "exec_command"), /bash/);
assertDenied(runGuard({ command: "Get-ChildItem", shell: "wsl" }, "exec_command"), /WSL/);
assertDenied(runGuard({ command: "Get-ChildItem", shell: "powershell.exe" }, "exec_command"), /Windows PowerShell 5\.1/);

// The `cmd` field a host may use instead of `command` is read the same way.
assertDenied(runGuard({ cmd: "cmd /c dir", shell: "powershell" }, "exec_command"), /cmd\.exe/);
assertAllowed(runGuard({ cmd: "Get-ChildItem", shell: "powershell" }, "exec_command"));

// Non-shell tools, other events, other platforms, and malformed input fail open.
assertAllowed(runGuard({ command: "cmd /c dir" }, "Read"));
assertAllowed(runGuard({ command: "cmd /c dir" }, "apply_patch"));
assertAllowed(runRawGuard(JSON.stringify({ hook_event_name: "PostToolUse", tool_name: "exec_command", tool_input: { command: "cmd /c dir" } })));
assertAllowed(runRawGuard("{not json"));
assertAllowed(runRawGuard(""));
assertAllowed(runGuard({ command: "cmd /c dir", shell: "cmd" }, "exec_command", "linux"));

console.log("engineering powershell guard tests passed: PowerShell 7 terminal discipline, cmd/bash/sh/wsl/Git Bash/Windows PowerShell 5.1 blocked at the command position and in nested command strings, and fail-safe input.");
