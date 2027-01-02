import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { archiveNote, inspectNotes, notesRoot, proseLines } from "../plugins/engineering/scripts/notes.ts";
import { workflowContext } from "../plugins/codex-plugin/hooks/engineering-workflow.ts";
import { buildPlugin } from "./package-plugin.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const temporary = await mkdtemp(path.join(tmpdir(), "azskills-engineering-"));
const project = path.join(temporary, "project with spaces");
const noteRoot = path.join(project, "docs/decisions");
const relative = "implemented/process/2026-12-07-engineering.md";
const noteFile = path.join(noteRoot, relative);
const hook = path.join(root, "plugins/codex-plugin/hooks/engineering-workflow.ts");
const valid = await readFile(path.join(root, "plugins/engineering/templates/implemented.md"), "utf8");

interface HookResult {
  readonly decision?: string;
  readonly reason?: string;
  readonly hookSpecificOutput?: {
    readonly hookEventName: string;
    readonly additionalContext?: string;
    readonly permissionDecision?: string;
    readonly permissionDecisionReason?: string;
    readonly updatedInput?: Record<string, unknown>;
  };
}

function runHook(event: unknown, executable = hook, extraEnv: Record<string, string> = {}): { output: HookResult; stderr: string } {
  const result = spawnSync(process.execPath, [executable], {
    cwd: project,
    input: typeof event === "string" ? event : JSON.stringify(event),
    encoding: "utf8",
    timeout: 30000,
    env: { ...process.env, AGENT_NOTE_ROOT: "", AZSKILLS_AUTO_GOAL: "1", AZSKILLS_NOTE_VALIDATION: "", PLUGIN_DATA: path.join(temporary, "hook data"), ...extraEnv },
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  return { output: JSON.parse(result.stdout.trim() || "{}") as HookResult, stderr: result.stderr };
}

const event = (name: string, session = "main"): Record<string, unknown> => ({ hook_event_name: name, cwd: project, session_id: session });

try {
  assert.equal(notesRoot(project), noteRoot);
  const legacyProject = path.join(temporary, "legacy project");
  const legacyRoot = path.join(legacyProject, ".agents/notes");
  const legacyNote = path.join(legacyRoot, "implemented/process/2026-12-07-legacy.md");
  await mkdir(path.dirname(legacyNote), { recursive: true });
  await writeFile(legacyNote, valid);
  assert.equal(notesRoot(legacyProject), legacyRoot);
  await mkdir(path.join(legacyProject, "docs/decisions/implemented/process"), { recursive: true });
  await writeFile(path.join(legacyProject, "docs/decisions/implemented/process/2026-12-07-new.md"), valid);
  assert.throws(() => notesRoot(legacyProject), /Both docs\/decisions and \.agents\/notes/);
  process.env.AGENT_NOTE_ROOT = ".agents/notes";
  assert.equal(notesRoot(legacyProject), legacyRoot);
  delete process.env.AGENT_NOTE_ROOT;
  const emptyProject = path.join(temporary, "empty project");
  await mkdir(emptyProject, { recursive: true });
  assert.equal(notesRoot(emptyProject), path.join(emptyProject, "docs/decisions"));
  await mkdir(path.join(emptyProject, "docs/decisions/implemented/process"), { recursive: true });
  await writeFile(path.join(emptyProject, "docs/decisions/implemented/process/2026-12-07-new.md"), valid);
  assert.equal(notesRoot(emptyProject), path.join(emptyProject, "docs/decisions"));
  const symlinkProject = path.join(temporary, "legacy symlink project");
  const symlinkRoot = path.join(symlinkProject, ".agents/notes");
  await mkdir(symlinkRoot, { recursive: true });
  await symlink(path.join(legacyRoot, "implemented"), path.join(symlinkRoot, "implemented"));
  assert.equal(notesRoot(symlinkProject), symlinkRoot);
  assert.match((await inspectNotes(symlinkRoot)).errors.join("\n"), /symbolic links are not supported/);
  await mkdir(path.join(symlinkProject, "docs/decisions/implemented/process"), { recursive: true });
  assert.equal(notesRoot(symlinkProject), symlinkRoot);
  assert.match((await inspectNotes(symlinkRoot)).errors.join("\n"), /symbolic links are not supported/);
  await writeFile(path.join(symlinkProject, "docs/decisions/implemented/process/2026-12-07-new.md"), valid);
  assert.throws(() => notesRoot(symlinkProject), /Both docs\/decisions and \.agents\/notes/);
  await mkdir(path.dirname(noteFile), { recursive: true });
  const context = workflowContext("UserPromptSubmit", true);
  assert.match(context, /DELIVERY DEFAULT:/);
  assert.match(context, /post-merge acceptance route without waiting for the user/);
  assert.match(context, /original acceptance criteria plus version\/tag decisions/);
  assert.match(context, /Publish every review round with score\/findings\/evidence/);
  assert.match(context, /create further PRs against the same issue until it passes/);
  assert.match(context, /never treat interruption, missing metadata or stale coordination state as revocation of local repair authority/);
  assert.match(context, /get_goal.*directly call create_goal/s);
  assert.match(context, /small local edit does not/);
  assert.match(context, /no unfinished goal/);
  assert.match(context, /no plugin-set token limit/);
  assert.match(context, /after the previous goal is complete/);
  assert.match(context, /create_goal\(\{"objective":"<goal contract>"\}\)/);
  assert.match(context, /Omit token_budget entirely/);
  assert.match(context, /never overwrite.*paused/s);
  assert.match(context, /higher-priority tool restrictions/);
  assert.match(context, /pause, stop, and cancellation/);
  assert.match(context, /GOAL CONTRACT: Translate informal requests semantically/);
  for (const field of ["Outcome:", "Scope:", "Constraints:", "Done when:", "Verify:", "Next:", "Stop when:"]) assert.ok(context.includes(field));
  assert.match(context, /Preserve manual criteria rather than weakening them/);
  assert.doesNotMatch(workflowContext("SubagentStart", true), /GOAL CONTRACT:/);
  assert.doesNotMatch(workflowContext("UserPromptSubmit", false), /GOAL CONTRACT:/);
  assert.match(context, /czm15053\/write-notes-like-deepseek/);
  assert.doesNotMatch(workflowContext("SubagentStart", true), /AUTOMATIC GOAL SELECTION/);
  assert.match(workflowContext("SubagentStart", true), /do not create or replace/);

  assert.deepEqual((await inspectNotes(path.join(temporary, "absent"))).errors, []);
  await writeFile(noteFile, valid);
  assert.deepEqual((await inspectNotes(noteRoot)).errors, []);
  for (const lifecycle of ["proposed", "rejected"]) {
    const target = path.join(noteRoot, lifecycle, "process/2026-12-07-example.md");
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, await readFile(path.join(root, "plugins/engineering/templates", lifecycle + ".md"), "utf8"));
  }
  assert.deepEqual((await inspectNotes(noteRoot)).errors, []);
  await writeFile(noteFile, valid.replace("Status: implemented", "Status: proposed"));
  assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /lifecycle status/);
  await writeFile(noteFile, valid + "\n## Proposal\n\nNot implemented.\n");
  assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /proposal sections/);
  await writeFile(noteFile, valid.replace("## Alternatives considered", "## Other"));
  assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /Alternatives considered/);
  await writeFile(noteFile, valid + "\n~~~text\n## Proposal\nStatus: implemented\n~~~\n<!--\n## Plan\n-->\n> ## Proposal\n");
  assert.deepEqual((await inspectNotes(noteRoot)).errors, []);
  assert.deepEqual(proseLines("````\n```\n## hidden\n````\n## visible"), ["## visible"]);
  await writeFile(noteFile, valid + "\n``[sample](missing.md)``\n\n`multiline\n[sample](missing.md)\ncode`\n");
  assert.deepEqual((await inspectNotes(noteRoot)).errors, []);
  await writeFile(noteFile, valid + "\n[missing](missing.md)\n");
  assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /missing relative link/);
  await writeFile(noteFile, valid + "\n[Missing\nreference](missing-wrapped.md)\n");
  assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /missing-wrapped.md/);
  await writeFile(noteFile, valid + "\n[Missing](\nmissing-destination-line.md\n)\n");
  assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /missing-destination-line.md/);
  await writeFile(noteFile, valid + "\n> [missing](missing.md)\n");
  assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /missing relative link/);
  await writeFile(noteFile, valid + "\n    [sample](missing.md)\n\n> ```markdown\n> [sample](missing.md)\n> ```\n");
  assert.deepEqual((await inspectNotes(noteRoot)).errors, []);
  await writeFile(noteFile, valid + "\n- Rendered list\n\n    [missing](missing.md)\n");
  assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /missing relative link/);
  await writeFile(noteFile, valid + "\nParagraph continues\n    [missing](missing.md)\n");
  assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /missing relative link/);
  for (const target of ["2026-12-07-target(with-parentheses).md", "2026-12-07-target with spaces.md", "2026-12-07-100%coverage.md"]) {
    await writeFile(path.join(path.dirname(noteFile), target), valid);
  }
  await writeFile(noteFile, valid + '\n[balanced](2026-12-07-target(with-parentheses).md "Title")\n[angle](<2026-12-07-target with spaces.md>)\n[percent](2026-12-07-100%coverage.md)\n[reference][decision]\n\n[decision]: <2026-12-07-target with spaces.md> "Title"\n');
  assert.deepEqual((await inspectNotes(noteRoot)).errors, []);
  await writeFile(noteFile, valid + "\n[related][missing]\n\n[missing]: missing-reference.md\n[percent](100%coverage.md)\n");
  const invalidLinks = (await inspectNotes(noteRoot)).errors.join("\n");
  assert.match(invalidLinks, /missing-reference.md/);
  assert.match(invalidLinks, /100%coverage.md/);
  for (const target of ["2026-12-07-target(with-parentheses).md", "2026-12-07-target with spaces.md", "2026-12-07-100%coverage.md"]) {
    await rm(path.join(path.dirname(noteFile), target));
  }
  await writeFile(noteFile, valid);
  runHook(event("UserPromptSubmit", "parent-with-child"));
  await writeFile(noteFile, valid.replace("## Decision", "## Proposal"));
  const childPrompt = runHook({ ...event("UserPromptSubmit", "parent-with-child"), agent_id: "child" });
  assert.match(childPrompt.output.hookSpecificOutput?.additionalContext ?? "", /do not create or replace/);
  assert.doesNotMatch(childPrompt.output.hookSpecificOutput?.additionalContext ?? "", /AUTOMATIC GOAL SELECTION/);
  assert.equal(runHook({ ...event("Stop", "parent-with-child"), agent_id: "child" }).output.decision, undefined);
  assert.equal(runHook(event("Stop", "parent-with-child")).output.decision, "block");
  runHook({ ...event("SubagentStart", "parent-with-child"), agent_id: "persisted-child" });
  const persistedChild = runHook(event("UserPromptSubmit", "persisted-child"));
  assert.match(persistedChild.output.hookSpecificOutput?.additionalContext ?? "", /do not create or replace/);
  assert.doesNotMatch(persistedChild.output.hookSpecificOutput?.additionalContext ?? "", /AUTOMATIC GOAL SELECTION/);
  assert.equal(runHook(event("Stop", "persisted-child")).output.decision, undefined);
  assert.match(runHook(event("Stop", "parent-with-child")).stderr, /already used/);
  await writeFile(noteFile, valid);
  await writeFile(path.join(noteRoot, "INDEX.md"), "Index");
  assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /expected <lifecycle>/);
  await rm(path.join(noteRoot, "INDEX.md"));

  const start = runHook(event("SessionStart"));
  assert.equal(start.output.hookSpecificOutput?.hookEventName, "SessionStart");
  assert.match(start.output.hookSpecificOutput?.additionalContext ?? "", /AUTOMATIC GOAL SELECTION/);
  assert.equal(runHook(event("Stop")).output.decision, undefined);
  await writeFile(noteFile, valid.replace("## Decision", "## Proposal"));
  runHook(event("SessionStart"));
  const interrupted = runHook(event("Stop"));
  assert.equal(interrupted.output.decision, "block");
  assert.match(interrupted.output.reason ?? "", /missing section: Decision/);
  runHook(event("SessionStart"));
  const bounded = runHook(event("Stop"));
  assert.equal(bounded.output.decision, undefined);
  assert.match(bounded.stderr, /already used/);
  await writeFile(noteFile, valid);
  const metadata = path.join(noteRoot, "archived/.seals.json");
  await mkdir(path.dirname(metadata), { recursive: true });
  for (const invalid of ["not JSON", "[]", '{"invalid":"hash"}']) {
    runHook(event("UserPromptSubmit", "malformed-seals"));
    await writeFile(metadata, invalid);
    assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /\.seals\.json/);
    assert.equal(runHook(event("Stop", "malformed-seals")).output.decision, "block");
    await rm(metadata);
  }
  assert.equal(runHook(event("Stop")).output.decision, undefined);

  await writeFile(noteFile, valid.replace("## Decision", "## Proposal"));
  runHook(event("UserPromptSubmit", "preexisting"));
  assert.equal(runHook(event("Stop", "preexisting")).output.decision, undefined);
  await writeFile(noteFile, valid);
  runHook(event("UserPromptSubmit", "second"));
  await writeFile(noteFile, valid.replace("## Decision", "## Proposal"));
  assert.equal(runHook({ ...event("Stop", "second"), stop_hook_active: true }).output.decision, undefined);
  const optedOut = runHook(event("UserPromptSubmit", "optout"), hook, { AZSKILLS_AUTO_GOAL: "0" });
  assert.match(optedOut.output.hookSpecificOutput?.additionalContext ?? "", /selection is disabled/);
  const child = runHook(event("SubagentStart"));
  assert.match(child.output.hookSpecificOutput?.additionalContext ?? "", /parent's goal/);
  assert.equal(runHook(event("PostToolUse")).output.hookSpecificOutput, undefined);
  assert.equal(runHook("invalid JSON").output.decision, undefined);
  assert.match(runHook("invalid JSON").stderr, /warning/);
  assert.equal(runHook({ hook_event_name: "UserPromptSubmit" }).output.hookSpecificOutput?.hookEventName, "UserPromptSubmit");
  await writeFile(noteFile, valid);

  const conventional = path.join(noteRoot, "0001-conventional-adr.md");
  const externalEnv = { AZSKILLS_NOTE_VALIDATION: "external" };
  const externalStart = runHook(event("UserPromptSubmit", "external"), hook, externalEnv);
  assert.match(externalStart.output.hookSpecificOutput?.additionalContext ?? "", /bundled-schema checks are disabled/);
  assert.match(externalStart.output.hookSpecificOutput?.additionalContext ?? "", /AUTOMATIC GOAL SELECTION/);
  await writeFile(conventional, "# Accepted ADR\n\nRepository-specific format.\n");
  assert.equal(runHook(event("Stop", "external"), hook, externalEnv).output.decision, undefined);
  await rm(conventional);

  const linked = path.join(noteRoot, "implemented/process/2026-12-07-linked.md");
  await writeFile(linked, valid + "\n[related](2026-12-07-engineering.md)\n");
  await assert.rejects(archiveNote(noteRoot, relative), /inbound link/);
  await writeFile(linked, valid + '\n[related](2026-12-07-engineering.md "Decision")\n');
  await assert.rejects(archiveNote(noteRoot, relative), /inbound link/);
  await writeFile(linked, valid + '\n[related][decision]\n\n[decision]: <2026-12-07-engineering.md> "Decision"\n');
  await assert.rejects(archiveNote(noteRoot, relative), /inbound link/);
  await writeFile(linked, valid + '\n> [related](2026-12-07-engineering.md)\n');
  await assert.rejects(archiveNote(noteRoot, relative), /inbound link/);
  await writeFile(linked, valid + '\n[Related\ndecision](2026-12-07-engineering.md)\n');
  await assert.rejects(archiveNote(noteRoot, relative), /inbound link/);
  const alias = "2026-12-07-ENGINEERING.md";
  if (await realpath(path.join(path.dirname(noteFile), alias)).catch(() => null) === await realpath(noteFile)) {
    await writeFile(linked, valid + "\n[related](" + alias + ")\n");
    await assert.rejects(archiveNote(noteRoot, relative), /inbound link/);
    await writeFile(linked, valid + "\n[related](../../implemented/process/" + alias + ")\n");
    await archiveNote(noteRoot, "implemented/process/2026-12-07-linked.md");
    await assert.rejects(archiveNote(noteRoot, relative), /inbound link.*archived/);
    await rm(path.join(noteRoot, "archived/process/2026-12-07-linked.md"));
    await rm(metadata);
  }
  assert.equal(await readFile(noteFile, "utf8"), valid);
  await writeFile(linked, valid);
  await archiveNote(noteRoot, relative);
  await writeFile(linked, valid + "\n[related](../../archived/process/2026-12-07-engineering.md)\n");
  await rm(noteFile);
  assert.deepEqual((await inspectNotes(noteRoot)).errors, []);
  await writeFile(linked, valid);
  await rm(path.join(noteRoot, relative.replace("implemented/", "archived/")));
  await rm(metadata);
  await writeFile(noteFile, valid);
  if (await realpath(path.join(path.dirname(noteFile), alias)).catch(() => null) === await realpath(noteFile)) {
    await archiveNote(noteRoot, relative.replace("engineering.md", "ENGINEERING.md"));
    assert.deepEqual((await inspectNotes(noteRoot)).errors, []);
    await rm(path.join(noteRoot, relative.replace("implemented/", "archived/")));
    await rm(metadata);
  }
  await writeFile(noteFile, valid + "\n> [related](2026-12-07-linked.md)\n");
  await assert.rejects(archiveNote(noteRoot, relative), /outbound relative link/);
  await writeFile(noteFile, valid + "\n[Related\ndecision](2026-12-07-linked.md)\n");
  await assert.rejects(archiveNote(noteRoot, relative), /outbound relative link/);
  await writeFile(noteFile, valid + "\n[related](2026-12-07-linked.md)\n");
  await assert.rejects(archiveNote(noteRoot, relative), /outbound relative link/);
  assert.equal(await readFile(noteFile, "utf8"), valid + "\n[related](2026-12-07-linked.md)\n");
  await writeFile(noteFile, valid + "\n[related](../../implemented/process/2026-12-07-linked.md)\n");
  await archiveNote(noteRoot, relative);
  assert.deepEqual((await inspectNotes(noteRoot)).errors, []);
  const archived = path.join(noteRoot, relative.replace("implemented/", "archived/"));
  assert.equal(await readFile(noteFile, "utf8"), valid + "\n[related](../../implemented/process/2026-12-07-linked.md)\n");
  await rm(noteFile);
  await assert.rejects(archiveNote(noteRoot, "implemented/process/2026-12-07-linked.md"), /inbound link.*archived/);
  await rm(linked);
  assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /archived\/.*missing relative link/);
  await writeFile(linked, valid);
  await rm(archived);
  await rm(path.join(noteRoot, "archived/.seals.json"));
  await writeFile(noteFile, valid);
  await rm(linked);
  await assert.rejects(archiveNote(noteRoot, "rejected/process/2026-12-07-example.md"), /Only implemented/);
  await writeFile(linked, valid);
  await writeFile(noteFile, valid.replace(/\r?\n/g, "\r\n"));
  const simultaneous = await Promise.allSettled([archiveNote(noteRoot, relative), archiveNote(noteRoot, "implemented/process/2026-12-07-linked.md")]);
  assert.equal(simultaneous.filter((result) => result.status === "fulfilled").length, 1);
  const refused = simultaneous.find((result) => result.status === "rejected");
  assert.ok(refused?.status === "rejected" && /already in progress/.test(String(refused.reason)));
  if (simultaneous[0]?.status === "rejected") await archiveNote(noteRoot, relative);
  else await archiveNote(noteRoot, "implemented/process/2026-12-07-linked.md");
  const concurrentSeals = JSON.parse(await readFile(path.join(noteRoot, "archived/.seals.json"), "utf8")) as Record<string, string>;
  assert.equal(Object.keys(concurrentSeals).length, 2);
  assert.deepEqual((await inspectNotes(noteRoot)).errors, []);
  assert.equal(await readFile(noteFile, "utf8"), valid.replace(/\r?\n/g, "\r\n"));
  await writeFile(noteFile, valid + "concurrent editor save retained\n");
  assert.deepEqual((await inspectNotes(noteRoot)).errors, []);
  await writeFile(archived, valid + "changed\n");
  assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /content changed/);
  await writeFile(archived, valid);
  const git = (...args: string[]): void => {
    const result = spawnSync("git", args, { cwd: project, encoding: "utf8", timeout: 30000 });
    assert.equal(result.status, 0, result.stderr);
  };
  git("init");
  const archiveLinkProject = path.join(temporary, "archive link migration");
  const archiveLinkLegacyRoot = path.join(archiveLinkProject, ".agents/notes");
  const archiveLinkNewRoot = path.join(archiveLinkProject, "docs/decisions");
  const archiveLinkSource = path.join(archiveLinkLegacyRoot, relative);
  const archiveLinkRelative = relative.replace("implemented/", "archived/");
  const archiveLinkTarget = path.join(archiveLinkProject, ".agents/plugins/marketplace.json");
  await mkdir(path.dirname(archiveLinkSource), { recursive: true });
  await mkdir(path.dirname(archiveLinkTarget), { recursive: true });
  await writeFile(archiveLinkTarget, "{}\n");
  await writeFile(archiveLinkSource, valid + "\n[marketplace](../../../plugins/marketplace.json)\n");
  const archiveLinkGit = spawnSync("git", ["init"], { cwd: archiveLinkProject, encoding: "utf8", timeout: 30000 });
  assert.equal(archiveLinkGit.status, 0, archiveLinkGit.stderr);
  await archiveNote(archiveLinkLegacyRoot, relative);
  await rm(archiveLinkSource);
  const archiveLinkBytes = await readFile(path.join(archiveLinkLegacyRoot, archiveLinkRelative));
  const archiveLinkSeals = await readFile(path.join(archiveLinkLegacyRoot, "archived/.seals.json"));
  assert.deepEqual((await inspectNotes(archiveLinkLegacyRoot)).errors, []);
  assert.equal(path.resolve(path.dirname(path.join(archiveLinkLegacyRoot, archiveLinkRelative)), "../../../plugins/marketplace.json"), archiveLinkTarget);
  await mkdir(path.dirname(archiveLinkNewRoot), { recursive: true });
  await rename(archiveLinkLegacyRoot, archiveLinkNewRoot);
  assert.match((await inspectNotes(archiveLinkNewRoot)).errors.join("\n"), /missing relative link/);
  await rename(archiveLinkNewRoot, archiveLinkLegacyRoot);
  assert.equal(notesRoot(archiveLinkProject), archiveLinkLegacyRoot);
  assert.deepEqual((await inspectNotes(archiveLinkLegacyRoot)).errors, []);
  assert.deepEqual(await readFile(path.join(archiveLinkLegacyRoot, archiveLinkRelative)), archiveLinkBytes);
  assert.deepEqual(await readFile(path.join(archiveLinkLegacyRoot, "archived/.seals.json")), archiveLinkSeals);
  for (const firstRoot of ["docs/decisions", ".agents/notes"]) {
    const sealProject = path.join(temporary, "seal history " + firstRoot.replaceAll("/", "-"));
    const initialRoot = path.join(sealProject, firstRoot);
    const laterRoot = path.join(sealProject, firstRoot === "docs/decisions" ? ".agents/notes" : "docs/decisions");
    const sealGit = (...args: string[]): void => {
      const result = spawnSync("git", args, { cwd: sealProject, encoding: "utf8", timeout: 30000 });
      assert.equal(result.status, 0, result.stderr);
    };
    await mkdir(path.dirname(path.join(initialRoot, relative)), { recursive: true });
    await writeFile(path.join(initialRoot, relative), valid);
    sealGit("init");
    await archiveNote(initialRoot, relative);
    await rm(path.join(initialRoot, relative));
    const sealPath = "archived/.seals.json";
    const originalSeal = await readFile(path.join(initialRoot, sealPath));
    sealGit("add", ".");
    sealGit("-c", "user.name=Engineering Test", "-c", "user.email=engineering@example.invalid", "commit", "--no-gpg-sign", "-m", "test: original seal");
    await mkdir(path.dirname(laterRoot), { recursive: true });
    await rename(initialRoot, laterRoot);
    const changedArchive = valid + "rewritten during root migration\n";
    await writeFile(path.join(laterRoot, archiveLinkRelative), changedArchive);
    await writeFile(path.join(laterRoot, sealPath), JSON.stringify({ [archiveLinkRelative]: createHash("sha256").update(changedArchive).digest("hex") }));
    sealGit("add", "-A");
    sealGit("-c", "user.name=Engineering Test", "-c", "user.email=engineering@example.invalid", "commit", "--no-gpg-sign", "-m", "test: conflicting migrated seal");
    assert.match((await inspectNotes(laterRoot)).errors.join("\n"), /committed archive is immutable/);
    await rename(laterRoot, initialRoot);
    assert.match((await inspectNotes(initialRoot)).errors.join("\n"), /committed archive is immutable/);
    await writeFile(path.join(initialRoot, archiveLinkRelative), valid);
    await writeFile(path.join(initialRoot, sealPath), originalSeal);
    assert.deepEqual((await inspectNotes(initialRoot)).errors, []);
  }
  const splitProject = path.join(temporary, "independent archive roots");
  const splitRoots = [path.join(splitProject, "docs/decisions"), path.join(splitProject, ".agents/notes")];
  const splitGit = (...args: string[]): void => {
    const result = spawnSync("git", args, { cwd: splitProject, encoding: "utf8", timeout: 30000 });
    assert.equal(result.status, 0, result.stderr);
  };
  for (const [index, splitRoot] of splitRoots.entries()) {
    const splitRelative = relative.replace("engineering.md", "independent-" + index + ".md");
    await mkdir(path.dirname(path.join(splitRoot, splitRelative)), { recursive: true });
    await writeFile(path.join(splitRoot, splitRelative), valid);
    await archiveNote(splitRoot, splitRelative);
    await rm(path.join(splitRoot, splitRelative));
  }
  splitGit("init");
  splitGit("add", ".");
  splitGit("-c", "user.name=Engineering Test", "-c", "user.email=engineering@example.invalid", "commit", "--no-gpg-sign", "-m", "test: independent archive sets");
  for (const splitRoot of splitRoots) {
    process.env.AGENT_NOTE_ROOT = path.relative(splitProject, splitRoot);
    assert.equal(notesRoot(splitProject), splitRoot);
    assert.deepEqual((await inspectNotes(notesRoot(splitProject))).errors, []);
  }
  delete process.env.AGENT_NOTE_ROOT;
  const splitPreferred = splitRoots[0]!;
  const splitLegacy = splitRoots[1]!;
  const splitArchive = archiveLinkRelative.replace("engineering.md", "independent-1.md");
  const splitSealPath = "archived/.seals.json";
  const splitPreferredSeals = JSON.parse(await readFile(path.join(splitPreferred, splitSealPath), "utf8")) as Record<string, string>;
  const splitLegacySeals = JSON.parse(await readFile(path.join(splitLegacy, splitSealPath), "utf8")) as Record<string, string>;
  await rm(path.join(splitLegacy, splitArchive));
  assert.match((await inspectNotes(splitPreferred)).errors.join("\n"), /committed archive is immutable/);
  await writeFile(path.join(splitPreferred, splitArchive), valid + "changed during consolidation\n");
  await writeFile(path.join(splitPreferred, splitSealPath), JSON.stringify({ ...splitPreferredSeals, [splitArchive]: createHash("sha256").update(valid + "changed during consolidation\n").digest("hex") }));
  assert.match((await inspectNotes(splitPreferred)).errors.join("\n"), /committed archive is immutable/);
  await writeFile(path.join(splitPreferred, splitArchive), valid);
  await writeFile(path.join(splitPreferred, splitSealPath), JSON.stringify({ ...splitPreferredSeals, ...splitLegacySeals }));
  await rm(splitLegacy, { recursive: true });
  assert.deepEqual((await inspectNotes(splitPreferred)).errors, []);
  await writeFile(path.join(project, "evidence.ts"), "export const evidence = true;\n");
  await writeFile(noteFile, valid + "\n[evidence](../../../../evidence.ts)\n");
  assert.deepEqual((await inspectNotes(noteRoot)).errors, []);
  await writeFile(path.join(temporary, "outside-project.md"), "outside\n");
  await writeFile(noteFile, valid + "\n[outside](../../../../../outside-project.md)\n");
  assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /escapes project root/);
  await writeFile(noteFile, valid);
  git("config", "core.autocrlf", "true");
  await writeFile(archived, valid.replace(/\r?\n/g, "\r\n"));
  git("add", "docs/decisions");
  git("-c", "user.name=Engineering Test", "-c", "user.email=engineering@example.invalid", "commit", "--no-gpg-sign", "-m", "test: seal archived notes");
  git("config", "core.autocrlf", "false");
  await rm(archived);
  git("checkout-index", "--force", "--all");
  assert.equal(await readFile(archived, "utf8"), valid.replace(/\r\n?/g, "\n"));
  assert.deepEqual((await inspectNotes(noteRoot)).errors, []);
  const sealFile = path.join(noteRoot, "archived/.seals.json");
  const originalSeals = await readFile(sealFile, "utf8");
  await writeFile(sealFile, "{}\n");
  assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /committed archive is immutable/);
  await writeFile(sealFile, originalSeals);
  const rewritten = valid + "committed rewrite\n";
  await writeFile(archived, rewritten);
  const alteredSeals = JSON.parse(originalSeals) as Record<string, string>;
  alteredSeals[relative.replace("implemented/", "archived/")] = createHash("sha256").update(rewritten).digest("hex");
  await writeFile(sealFile, JSON.stringify(alteredSeals));
  git("add", "docs/decisions");
  git("-c", "user.name=Engineering Test", "-c", "user.email=engineering@example.invalid", "commit", "--no-gpg-sign", "-m", "test: committed archive rewrite");
  assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /committed archive is immutable/);
  await writeFile(archived, valid);
  await writeFile(sealFile, originalSeals);
  assert.deepEqual((await inspectNotes(noteRoot)).errors, []);
  const migrationRoot = path.join(project, ".agents/notes");
  const legacyOnlyName = "archived/process/2026-12-07-migrated-only.md";
  const legacyOnly = path.join(noteRoot, legacyOnlyName);
  await writeFile(legacyOnly, valid);
  const legacySeals = { ...JSON.parse(originalSeals) as Record<string, string>, [legacyOnlyName]: createHash("sha256").update(valid).digest("hex") };
  await writeFile(sealFile, JSON.stringify(legacySeals));
  await mkdir(path.dirname(migrationRoot), { recursive: true });
  await rename(noteRoot, migrationRoot);
  git("add", "-A", "docs/decisions", ".agents/notes");
  git("-c", "user.name=Engineering Test", "-c", "user.email=engineering@example.invalid", "commit", "--no-gpg-sign", "-m", "test: migrate decision records");
  await rename(migrationRoot, noteRoot);
  assert.deepEqual((await inspectNotes(noteRoot)).errors, []);
  const legacyOnlyRewrite = valid + "legacy-only rewrite\n";
  await writeFile(legacyOnly, legacyOnlyRewrite);
  await writeFile(sealFile, JSON.stringify({ ...legacySeals, [legacyOnlyName]: createHash("sha256").update(legacyOnlyRewrite).digest("hex") }));
  assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /committed archive is immutable/);
  await writeFile(legacyOnly, valid);
  await writeFile(sealFile, JSON.stringify(legacySeals));
  const migratedArchive = path.join(noteRoot, relative.replace("implemented/", "archived/"));
  const migratedSeals = JSON.parse(originalSeals) as Record<string, string>;
  const migratedRewrite = valid + "rewrite after migration\n";
  await writeFile(migratedArchive, migratedRewrite);
  migratedSeals[relative.replace("implemented/", "archived/")] = createHash("sha256").update(migratedRewrite).digest("hex");
  await writeFile(sealFile, JSON.stringify(migratedSeals));
  assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /committed archive is immutable/);
  await writeFile(migratedArchive, valid);
  await writeFile(sealFile, originalSeals);
  const movedRoot = path.join(project, ".agents/notes-saved");
  await rename(noteRoot, movedRoot);
  assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /notes root missing/);
  runHook(event("UserPromptSubmit", "root-delete"));
  await rename(movedRoot, noteRoot);
  runHook(event("UserPromptSubmit", "root-delete"));
  await rename(noteRoot, movedRoot);
  assert.equal(runHook(event("Stop", "root-delete")).output.decision, "block");
  await rename(movedRoot, noteRoot);
  await rm(archived);
  assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /sealed archive missing/);

  const build = await buildPlugin(root, "engineering", path.join(temporary, "plugin"));
  const entry = await readFile(build.skillEntry, "utf8");
  assert.match(entry, /First read the \[engineering workflow\]/);
  const hooks = JSON.parse(await readFile(path.join(build.directory, build.hooks!), "utf8")) as {
    hooks: Record<string, { hooks: { command: string }[] }[]>;
  };
  for (const name of ["SessionStart", "UserPromptSubmit", "SubagentStart", "PreToolUse", "Stop"]) {
    assert.ok(hooks.hooks[name]?.some((group) => group.hooks.some((item) => item.command.includes("dispatch.ts"))), name + " must participate");
  }
  const packagedHook = path.join(build.directory, "plugins/codex-plugin/hooks/engineering-workflow.ts");
  const packaged = runHook(event("UserPromptSubmit", "packaged"), packagedHook);
  assert.match(packaged.output.hookSpecificOutput?.additionalContext ?? "", /directly call create_goal/);
  assert.ok((packaged.output.hookSpecificOutput?.additionalContext ?? "").includes(JSON.stringify(path.join(build.directory, "plugins/engineering/references/workflow.md"))));
  const packagedDispatch = path.join(build.directory, "plugins/codex-plugin/hooks/dispatch.ts");
  const goalSession = "goal-budget";
  const submitGoalPrompt = (prompt: string, turnId: string) => runHook({
    ...event("UserPromptSubmit", goalSession), turn_id: turnId, prompt,
  }, packagedDispatch);
  const goalDecision = (args: Record<string, unknown>, turnId: string, toolName = "create_goal") => runHook({
    ...event("PreToolUse", goalSession),
    turn_id: turnId,
    tool_name: toolName,
    tool_input: args,
  }, packagedDispatch).output.hookSpecificOutput;
  const firstGoal = { objective: "Verify the first change" };
  submitGoalPrompt("Verify the first change", "first-goal-turn");
  assert.equal(goalDecision(firstGoal, "first-goal-turn")?.permissionDecision, undefined);
  runHook({ ...event("Stop", goalSession), turn_id: "first-goal-turn" }, packagedDispatch);
  const followUp = submitGoalPrompt("继续验证下一项改进。", "next-goal-turn");
  assert.match(followUp.output.hookSpecificOutput?.additionalContext ?? "", /create_goal\(\{"objective":"<goal contract>"\}\)/);
  const nextGoal = { objective: "验证下一项改进" };
  for (const budget of [1, 0, null, "1", -1, 5000, "unlimited"]) {
    const normalized = goalDecision({ ...nextGoal, token_budget: budget }, "next-goal-turn");
    assert.equal(normalized?.permissionDecision, "allow");
    assert.deepEqual(normalized?.updatedInput, nextGoal, `unexpected budget ${budget}`);
  }
  assert.equal(goalDecision(nextGoal, "next-goal-turn")?.permissionDecision, undefined);
  assert.equal(goalDecision({ token_budget: 1 }, "next-goal-turn")?.permissionDecision, "deny");
  for (const toolName of ["goals.create_goal", "goals__create_goal", "goalscreate_goal"]) {
    assert.deepEqual(goalDecision({ ...nextGoal, token_budget: 1 }, "next-goal-turn", toolName)?.updatedInput, nextGoal);
  }
  const unrelated = goalDecision({ ...nextGoal, token_budget: 1 }, "next-goal-turn", "mcp__fixture__create_goal");
  assert.equal(unrelated?.permissionDecision, undefined);
  assert.equal(unrelated?.updatedInput, undefined);
  assert.match(await readFile(path.join(build.directory, "plugins/engineering/references/source.md"), "utf8"), /72573a5b179de7798bbb7c4aeacdc0df6bf62439/);
  const packagedVerifier = spawnSync(process.execPath, [path.join(build.directory, "plugins/engineering/scripts/notes.ts"), "verify"], {
    cwd: project, encoding: "utf8", env: { ...process.env, AGENT_NOTE_ROOT: path.join(temporary, "no notes") },
  });
  assert.equal(packagedVerifier.status, 0, packagedVerifier.stderr);
  const escape = path.join(temporary, "escape.md");
  await writeFile(escape, "external");
  const link = path.join(noteRoot, "implemented/process/2026-12-07-symlink.md");
  try {
    await symlink(escape, link);
    assert.match((await inspectNotes(noteRoot)).errors.join("\n"), /symbolic links/);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EPERM") throw error;
  }
  process.stdout.write("Engineering workflow: native goal steering, notes, bounded hooks, and isolated package checks passed.\n");
} finally {
  await rm(temporary, { recursive: true, force: true });
}
