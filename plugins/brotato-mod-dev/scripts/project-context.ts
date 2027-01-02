import { readFileSync, statSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";

function isBrotatoProject(directory: string): boolean {
  while (true) {
    const project = join(directory, "project.godot");
    const info = statSync(project, { throwIfNoEntry: false });
    if (info) {
      if (!info.isFile() || info.size > 4 * 1024 * 1024) return false;
      let section = "";
      let versionMatches = false;
      for (const line of readFileSync(project, "utf8").split(/\r?\n/)) {
        const entry = line.trim();
        if (entry.startsWith("[")) section = entry;
        if (!section && /^config_version\s*=\s*4$/.test(entry)) versionMatches = true;
        if (section === "[application]" && /^config\/name\s*=\s*"Brotato"$/i.test(entry)) return versionMatches;
      }
      return false;
    }
    const parent = dirname(directory);
    if (parent === directory) return false;
    directory = parent;
  }
}

type HookEvent = { hook_event_name?: string; cwd?: string };
function route(event: HookEvent | null): { continue: true; hookSpecificOutput: { hookEventName: string; additionalContext: string } } | undefined {
  const name = event?.hook_event_name;
  if (name !== "SessionStart" && name !== "UserPromptSubmit") return;
  if (!event || typeof event.cwd !== "string" || !isAbsolute(event.cwd) || !isBrotatoProject(event.cwd)) return;
  return {
    continue: true,
    hookSpecificOutput: {
      hookEventName: name,
      additionalContext: "Brotato project detected. For development in this project, load brotato-mod-dev first, even for short requests about GDScript, scenes or resources. Follow it for gameplay, mod conventions, registration and packaging. Use `godot-dev` (`godot-3-dev`) as support for engine APIs, syntax, checks and the project-locked runtime. This does not redirect unrelated tasks, wiki editing or standalone artwork.",
    },
  };
}

try {
  const result = route(JSON.parse(readFileSync(0, "utf8")) as HookEvent);
  if (result) process.stdout.write(`${JSON.stringify(result)}\n`);
} catch {
  process.exitCode = 0;
}
