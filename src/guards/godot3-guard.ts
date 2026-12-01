/*
 * Godot 3.x write guard, host-neutral.
 *
 * A Godot 3.x project must not receive Godot 4.x constructs, and a static check
 * has to run before and after a write so a broken script never survives the
 * edit. The rule is the same under every host, so the decision engine lives
 * here: no stdin, no stdout, no plugin-root lookup. `runGodotGuard` takes the
 * event and the installed plugin directory and returns the payload the host
 * should act on.
 */
import { access, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import {
  findLexicalViolations,
  findVirtualRecalls,
  fourXSceneTypes,
  maskCommentsAndStrings,
} from '../../plugins/godot-3-dev/scripts/godot3-lexical.ts';
import { errorMessage, isRecord } from '../../plugins/godot-3-dev/scripts/runtime.ts';
import type { HookEvent } from '../../plugins/godot-3-dev/scripts/types.ts';

interface Violation {
  file: string;
  code: string;
  message: string;
}

interface CheckerFinding {
  file: string;
  line: number;
  column: number;
  code: string;
  message: string;
}

interface CheckerReport {
  errors?: CheckerFinding[];
  warnings?: CheckerFinding[];
  checked?: string[];
}

interface CheckerResult {
  report?: CheckerReport;
  unavailable?: string;
}

interface PatchSection {
  action: string | undefined;
  file: string;
  lines: string[];
}

interface HunkHeader {
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
}

interface Hunk {
  header: HunkHeader | null;
  old: string[];
  next: string[];
}

interface ProposedEntry {
  file: string;
  content: string;
}

// The host supplies the installed plugin directory, so nothing here reads the
// environment and the same engine runs under any host.
let pluginRoot = '';

const godotExtensions = new Set(['.gd', '.tscn', '.escn']);
const checkerTimeoutMs = 15000;
const postCheckTimeoutMs = 30000;
const checkerMaxBuffer = 16 * 1024 * 1024;
const runtimeLimit = '\nStatic checks do not prove runtime semantics; run the Godot 3.6 parser or headless project check.';

function isGodotPath(file: string): boolean {
  const base = path.basename(file).toLowerCase();
  return base === 'project.godot' || godotExtensions.has(path.extname(file).toLowerCase());
}

function toolInput(event: HookEvent): Record<string, unknown> {
  return isRecord(event.tool_input) ? event.tool_input : {};
}

function patchFiles(patch: unknown, event: HookEvent): Map<string, string[]> {
  const files = new Map<string, string[]>();
  let current: string | null = null;
  for (const line of String(patch ?? '').split(/\r?\n/)) {
    const section = /^\*\*\* (?:Add|Update|Delete) File: (.+)$/.exec(line);
    if (section) {
      const target = (section[1] ?? '').trim();
      current = resolveToolPath(target, event);
      if (!files.has(current)) files.set(current, []);
      continue;
    }
    if (current === null) continue;
    if (line.startsWith('+')) files.get(current)?.push(line.slice(1));
  }
  return files;
}

// Codex serializes the canonical `apply_patch` call as `{ "command": patch }`.
// Older hook payloads and synthetic events use `patch` or `input`; accepting all
// three keeps real Codex and portable events on the same checker path.
function patchText(input: Record<string, unknown>): string {
  if (typeof input.patch === 'string') return input.patch;
  if (typeof input.command === 'string') return input.command;
  if (typeof input.input === 'string') return input.input;
  return '';
}

function changedFiles(event: HookEvent): Map<string, string[]> {
  const input = toolInput(event);
  if (event.tool_name === 'apply_patch') return patchFiles(patchText(input), event);
  const file = input.file_path ?? input.path ?? input.filePath;
  if (!file) return new Map();
  if (event.tool_name === 'MultiEdit') {
    const lines: string[] = [];
    for (const edit of Array.isArray(input.edits) ? input.edits : []) {
      if (isRecord(edit) && typeof edit.new_string === 'string') lines.push(...edit.new_string.split(/\r?\n/));
    }
    return new Map([[resolveToolPath(file, event), lines]]);
  }
  const content = input.content ?? input.new_string;
  return new Map([[resolveToolPath(file, event), content == null ? [] : String(content).split(/\r?\n/)]]);
}

// Shell writes cannot be reconstructed before execution, so the guard only
// blocks commands that both name a Godot file and carry a high-confidence
// write shape. Reads such as `Get-Content Player.gd` stay allowed.
const shellWriteIndicators: { pattern: RegExp; label: string }[] = [
  { pattern: /\b(?:Set-Content|Add-Content|Out-File|Tee-Object)\b/i, label: 'PowerShell content cmdlet' },
  { pattern: /\b(?:Copy-Item|Move-Item|New-Item|cp|mv|copy|move|rsync|scp)\b/i, label: 'file copy, move, or create command' },
  { pattern: /\b(?:writeFileSync|writeFile|appendFileSync|appendFile|createWriteStream)\b/, label: 'Node write API' },
  { pattern: /\bwrite_(?:text|bytes)\s*\(/i, label: 'Python write API' },
  { pattern: /\bopen\s*\([^)]*["'][wa]\+?["']/i, label: 'file open for write' },
  { pattern: /\bsed\b[^\n|;&]*\s-[a-zA-Z.]*i/, label: 'in-place sed' },
  { pattern: /\bperl\b[^\n|;&]*\s-[a-zA-Z]*i/, label: 'in-place perl' },
  { pattern: /\bgit\s+(?:apply|checkout|restore)\b/i, label: 'git working-tree write' },
  { pattern: /(?:^|[^-\w])patch\b/i, label: 'patch application' },
];

function godotToken(value: string): string | null {
  const cleaned = value.replace(/^["'`(]+|["'`),;:]+$/g, '').replace(/:\d+$/, '');
  if (!cleaned) return null;
  const base = cleaned.toLowerCase();
  return base === 'project.godot' || /\.(?:gd|tscn|escn)$/.test(base) ? cleaned : null;
}

// Split on path separators, commas, and `=` so `--files=a.gd,b.gd` still
// yields both targets. Quoted prose is tokenized too; the write-shape gate
// keeps a mention inside a commit message from denying on its own.
function shellGodotPaths(command: unknown): string[] {
  const found: string[] = [];
  for (const match of String(command ?? '').matchAll(/[^\s"'`|;&<>()]+/g)) {
    for (const part of match[0].split(/[\\/,=]/)) {
      const token = godotToken(part);
      if (token && !found.includes(token)) found.push(token);
    }
  }
  return found;
}

function redirectTargets(command: unknown): string[] {
  const targets: string[] = [];
  for (const match of String(command ?? '').matchAll(/(?:^|[^<>])(?:>>?)\s*("[^"]+"|'[^']+'|[^\s<>|;&]+)/g)) {
    const target = match[1];
    if (target !== undefined) targets.push(target);
  }
  return targets;
}

function maskQuotedText(text: string): string {
  return text.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g, (match) => ' '.repeat(match.length));
}

const shellInterpreterEval = /\b(?:pwsh|powershell|cmd|bash|sh|zsh|fish|node|deno|bun|python[\d.]*|py|perl|ruby)\b[^\n|;&]*?\s(?:--?|\/)?(?:command|encodedcommand|c|e|eval|k|lc)\b/i;

// A quoted interpreter payload is executable code, so keep it visible to the
// write indicators. Quoted prose elsewhere, such as a commit message, is not.
function shellIndicatorText(command: unknown): string {
  const text = String(command ?? '');
  const masked = maskQuotedText(text);
  const evaluated = shellInterpreterEval.exec(masked);
  if (!evaluated) return masked;
  const end = evaluated.index + evaluated[0].length;
  return masked.slice(0, end) + text.slice(end);
}

// Evidence that a shell command may change a file. Read-only commands that
// merely name Godot files (`Get-Content Player.gd`, `rg -g '*.gd'`) must not
// rerun the checker and block on pre-existing errors.
function shellWriteEvidence(command: unknown): string | null {
  const text = String(command ?? '');
  for (const target of redirectTargets(text)) {
    if (shellGodotPaths(target).length) return 'output redirect into ' + target;
  }
  const indicatorText = shellIndicatorText(text);
  for (const indicator of shellWriteIndicators) {
    if (indicator.pattern.test(indicatorText)) return indicator.label;
  }
  return null;
}

// Whole-project post-checks must not turn unrelated shell writes into
// pre-existing-error failures. They stay useful for rewrites whose targets
// are not explicit, such as patches, VCS restores, and Godot-file globs.
function shellWritesGodotProject(command: unknown): boolean {
  const text = shellIndicatorText(command);
  return shellGodotPaths(command).length > 0 || /\b(?:git\s+(?:apply|checkout|restore)|patch\b|\*\.(?:gd|tscn|escn)|project\.godot)/i.test(text);
}

function shellWriteReason(command: unknown): string | null {
  const godot = shellGodotPaths(command);
  const first = godot[0];
  if (first === undefined) return null;
  const evidence = shellWriteEvidence(command);
  return evidence ? evidence + ' touching ' + first : null;
}

function shellDeny(reason: string): Record<string, unknown> {
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason:
        'Shell command appears to write a Godot 3.x file (' + reason + '). ' +
        'The guard can only verify proposed content that Codex exposes as a patch, so use apply_patch for this change. ' +
        'If the file must be generated, run the checker afterwards and report its result.',
    },
  };
}

function countOccurrences(text: string, needle: string): number {
  if (!needle) return 0;
  let count = 0;
  let offset = 0;
  while (true) {
    const found = text.indexOf(needle, offset);
    if (found < 0) return count;
    count += 1;
    offset = found + needle.length;
  }
}

function resolveToolPath(file: unknown, event: HookEvent): string {
  const value = String(file);
  return path.resolve(event.cwd ? String(event.cwd) : process.cwd(), value);
}

function toolPath(event: HookEvent): string | null {
  const input = toolInput(event);
  const file = input.file_path ?? input.path ?? input.filePath;
  return typeof file === 'string' && file.trim() ? resolveToolPath(file, event) : null;
}

async function readExisting(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf8');
  } catch {
    return null;
  }
}

// Apply one Edit-style replacement list in order. Returns null when any step is
// ambiguous, because a guessed reconstruction would deny a legal write.
function applyEdits(current: string, edits: unknown[]): string | null {
  let text = current;
  for (const edit of edits) {
    if (!isRecord(edit) || typeof edit.old_string !== 'string' || typeof edit.new_string !== 'string') return null;
    const occurrences = countOccurrences(text, edit.old_string);
    if (occurrences === 0) return null;
    if (!edit.replace_all && occurrences !== 1) return null;
    text = edit.replace_all === true
      ? text.split(edit.old_string).join(edit.new_string)
      : text.replace(edit.old_string, edit.new_string);
  }
  return text;
}

async function completeToolFiles(event: HookEvent): Promise<Map<string, string>> {
  const input = toolInput(event);
  const output = new Map<string, string>();
  const resolved = toolPath(event);
  if (!resolved) return output;
  if ((event.tool_name === 'Write' || event.tool_name === 'Edit') && typeof input.content === 'string') {
    output.set(resolved, input.content);
    return output;
  }
  if (event.tool_name !== 'Edit' && event.tool_name !== 'MultiEdit') return output;
  const current = await readExisting(resolved);
  if (current == null) return output;
  const edits: unknown[] = event.tool_name === 'MultiEdit'
    ? (Array.isArray(input.edits) ? input.edits : [])
    : [input];
  if (!edits.length) return output;
  const next = applyEdits(current, edits);
  if (next != null) output.set(resolved, next);
  return output;
}

function parsePatchSections(patch: unknown): PatchSection[] {
  const sections: PatchSection[] = [];
  let current: PatchSection | null = null;
  for (const line of String(patch ?? '').split(/\r?\n/)) {
    const section = /^\*\*\* (Add|Update|Delete) File: (.+)$/.exec(line);
    if (section) {
      current = { action: section[1], file: (section[2] ?? '').trim(), lines: [] };
      sections.push(current);
      continue;
    }
    if (current) current.lines.push(line);
  }
  return sections;
}

function applyPatchHunks(source: string, lines: string[]): string | null {
  const sourceLines = source.replace(/\r\n/g, '\n').split('\n');
  const hunks: Hunk[] = [];
  let hunk: Hunk | null = null;
  for (const line of lines) {
    if (line.startsWith('@@')) {
      hunk = { header: parseHunkHeader(line), old: [], next: [] };
      hunks.push(hunk);
      continue;
    }
    if (!hunk || line === '\\ No newline at end of file') continue;
    if (line.startsWith(' ')) {
      hunk.old.push(line.slice(1));
      hunk.next.push(line.slice(1));
    } else if (line.startsWith('-')) {
      hunk.old.push(line.slice(1));
    } else if (line.startsWith('+') && !line.startsWith('+++')) {
      hunk.next.push(line.slice(1));
    }
  }
  if (!hunks.length) return null;
  let delta = 0;
  for (const item of hunks) {
    if (!item.old.length) {
      // A pure insertion has no context to search for. Trust recorded old line
      // numbers only; a bare `@@` or section-only header is ambiguous, so the
      // hook falls back to the lexical guard instead of guessing a position.
      const header = item.header;
      if (!header || header.oldStart == null) return null;
      const at = (header.oldCount === 0 ? header.oldStart : header.oldStart - 1) + delta;
      if (at < 0 || at > sourceLines.length) return null;
      sourceLines.splice(at, 0, ...item.next);
      delta += item.next.length;
      continue;
    }
    let matchAt = -1;
    let matches = 0;
    for (let index = 0; index <= sourceLines.length - item.old.length; index += 1) {
      if (item.old.every((line, offset) => sourceLines[index + offset] === line)) {
        if (matchAt < 0) matchAt = index;
        matches += 1;
      }
    }
    if (matches === 0) return null;
    if (matches > 1) {
      // Repeated context is only safe when the hunk header records old line
      // numbers. Section-only headers (`@@ func _ready():`) stay ambiguous and
      // fall back to the lexical guard.
      const header = item.header;
      if (!header || header.oldStart == null) return null;
      const anchored = header.oldStart - 1 + delta;
      if (anchored < 0 || anchored > sourceLines.length - item.old.length) return null;
      if (!item.old.every((line, offset) => sourceLines[anchored + offset] === line)) return null;
      matchAt = anchored;
    }
    sourceLines.splice(matchAt, item.old.length, ...item.next);
    delta += item.next.length - item.old.length;
  }
  return sourceLines.join('\n');
}

function parseHunkHeader(line: string): HunkHeader | null {
  const match = /^@@(?:\s+-(\d+)(?:,(\d+))?\s+\+(\d+)(?:,(\d+))?)?\s*@@/.exec(line);
  if (!match || !match[1]) return null;
  return {
    oldStart: Number(match[1]),
    oldCount: match[2] === undefined ? 1 : Number(match[2]),
    newStart: Number(match[3]),
    newCount: match[4] === undefined ? 1 : Number(match[4]),
  };
}

async function completePatchFiles(event: HookEvent): Promise<Map<string, string>> {
  if (event.tool_name !== 'apply_patch') return new Map();
  const output = new Map<string, string>();
  for (const section of parsePatchSections(patchText(toolInput(event)))) {
    const resolved = resolveToolPath(section.file, event);
    if (section.action === 'Delete') continue;
    if (section.action === 'Add') {
      const added = section.lines
        .filter((line) => line.startsWith('+'))
        .map((line) => line.slice(1));
      if (added.length || section.lines.some((line) => line === '')) output.set(resolved, added.join('\n'));
      continue;
    }
    const current = await readExisting(resolved);
    if (current == null) continue;
    const next = applyPatchHunks(current, section.lines);
    if (next != null) output.set(resolved, next);
  }
  return output;
}

async function reconstructableFiles(event: HookEvent): Promise<Map<string, string>> {
  const complete = await completeToolFiles(event);
  const patchFileMap = await completePatchFiles(event);
  for (const [file, content] of patchFileMap) complete.set(file, content);
  return complete;
}

function violations(files: Map<string, string[]>): Violation[] {
  const found: Violation[] = [];
  for (const [file, lines] of files) {
    if (!isGodotPath(file)) continue;
    const text = lines.join('\n');
    const extension = path.extname(file).toLowerCase();
    if (path.basename(file).toLowerCase() === 'project.godot') {
      found.push(...projectManifestViolations(file, text));
      continue;
    }
    if (!godotExtensions.has(extension)) continue;
    // Scene files and scripts are parsed differently: a GDScript string that
    // contains "[gd_scene" must not turn a script into a scene.
    if (extension === '.tscn' || extension === '.escn') {
      if (/\[gd_scene\b[^\]]*\bformat\s*=\s*3\b/.test(text)) {
        found.push({ file, code: 'WRONG_SCENE_FORMAT', message: 'scene format=3 is not Godot 3.x' });
      }
      for (const match of text.matchAll(/\[node\b[^\]]*\btype\s*=\s*"([^"]+)"[^\]]*\]/g)) {
        const nodeType = match[1];
        if (nodeType !== undefined && fourXSceneTypes.has(nodeType)) {
          found.push({ file, code: 'GODOT4_SCENE_TYPE', message: 'scene node type ' + nodeType + ' is Godot 4.x' });
        }
      }
      continue;
    }
    const mask = maskCommentsAndStrings(text);
    for (const match of findVirtualRecalls(mask)) {
      found.push({ file, code: 'VIRTUAL_RECALL', message: 'engine-dispatched virtual ._' + match.name + '() is re-called' });
    }
    for (const issue of findLexicalViolations(mask)) {
      found.push({ file, code: issue.code, message: issue.message + ': ' + issue.text });
    }
  }
  return found;
}

function projectManifestViolations(file: string, text: string): Violation[] {
  if (!/(^|\n)\s*config_version\s*=\s*5\b/.test(maskCommentsAndStrings(text))) return [];
  return [{ file, code: 'GODOT4_PROJECT', message: 'config_version=5 is a Godot 4.x project' }];
}

// The manifest check must survive an ambiguous patch or a broken checker: in a
// Godot 4.x project even a clean-looking 3.x script write is wrong. The write
// itself is excluded so fixing project.godot from 5 to 4 stays possible.
async function manifestViolations(files: Map<string, string[]>): Promise<Violation[]> {
  const found: Violation[] = [];
  const seen = new Set<string>();
  for (const file of files.keys()) {
    if (!isGodotPath(file) || path.basename(file).toLowerCase() === 'project.godot') continue;
    const root = await projectRoot(file);
    if (seen.has(root)) continue;
    seen.add(root);
    const text = await readExisting(path.join(root, 'project.godot'));
    if (text != null) found.push(...projectManifestViolations(path.join(root, 'project.godot'), text));
  }
  return found;
}

function deny(findings: Violation[]): Record<string, unknown> {
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: findings.map((item) => item.file + ': ' + item.code + ' - ' + item.message).join('; ') } };
}

const checkerScript = (): string => path.join(pluginRoot, 'scripts', 'check-godot-3x.ts');
const apiScript = (): string => path.join(pluginRoot, 'references', 'api-3.6.json');

// Run the full checker with the project on disk as `--root` and the proposed
// contents as `--overlay`, so inheritance, signals, and res:// targets resolve
// project-wide without copying the project into a temporary directory.
function checkerFindings(value: unknown): CheckerFinding[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is CheckerFinding =>
    isRecord(item)
    && typeof item.file === 'string'
    && typeof item.line === 'number'
    && typeof item.column === 'number'
    && typeof item.code === 'string'
    && typeof item.message === 'string',
  );
}

function toCheckerReport(value: unknown): CheckerReport {
  if (!isRecord(value)) return {};
  const report: CheckerReport = {
    errors: checkerFindings(value.errors),
    warnings: checkerFindings(value.warnings),
  };
  if (Array.isArray(value.checked)) {
    report.checked = value.checked.filter((item): item is string => typeof item === 'string');
  }
  return report;
}

function runChecker({ root, overlay, files, timeout }: { root: string; overlay?: string; files: string[]; timeout: number }): CheckerResult {
  const args = [checkerScript(), '--root', root, '--api', apiScript(), '--json'];
  if (overlay) args.push('--overlay', overlay);
  if (files.length) args.push('--files', files.join(','));
  const result = spawnSync(process.execPath, args, {
    encoding: 'utf8',
    timeout,
    maxBuffer: checkerMaxBuffer,
  });
  if (result.error || result.status === 2) {
    return { unavailable: result.error?.message ?? (result.stderr || 'exit code 2').trim() };
  }
  try {
    const parsed: unknown = JSON.parse(result.stdout);
    return { report: toCheckerReport(parsed) };
  } catch {
    return { unavailable: 'checker returned non-JSON output: ' + String(result.stdout ?? '').slice(0, 200) };
  }
}

async function preCheck(proposed: Map<string, string>): Promise<{ findings: Violation[]; notes: string[] }> {
  const godotFiles = [...proposed.entries()].filter(([file]) => isGodotPath(file));
  if (!godotFiles.length) return { findings: [], notes: [] };
  const groups = new Map<string, ProposedEntry[]>();
  for (const [file, content] of godotFiles) {
    const root = await projectRoot(file);
    const entries = groups.get(root) ?? [];
    entries.push({ file, content });
    groups.set(root, entries);
  }
  const findings: Violation[] = [];
  const notes: string[] = [];
  for (const [root, entries] of groups) {
    let staging: string | null = null;
    try {
      staging = await mkdtemp(path.join(tmpdir(), 'azskills-godot-precheck-'));
      const targets: string[] = [];
      for (const entry of entries) {
        const relative = relativeToRoot(root, entry.file);
        if (!relative) continue;
        const staged = path.join(staging, ...relative.split('/'));
        await mkdir(path.dirname(staged), { recursive: true });
        await writeFile(staged, entry.content, 'utf8');
        if (!targets.includes(relative)) targets.push(relative);
      }
      await includeProjectManifest(root, targets);
      if (!targets.length) continue;
      const { report, unavailable } = runChecker({ root, overlay: staging, files: targets, timeout: checkerTimeoutMs });
      if (unavailable) {
        // Never deny solely because the checker is unavailable: a broken
        // checker must not block every Godot write. The lexical guard already
        // ran and the note asks the agent to verify manually.
        notes.push('Full Godot 3.x checker unavailable for ' + targets.join(', ') + ': ' + unavailable + '. Only lexical checks ran; run the checker manually.');
        continue;
      }
      for (const issue of report?.errors ?? []) {
        findings.push({
          file: path.resolve(root, ...issue.file.split('/')),
          code: issue.code,
          message: 'full checker at ' + issue.line + ':' + issue.column + ': ' + issue.message,
        });
      }
    } catch (error) {
      notes.push('Full Godot 3.x checker could not stage ' + (entries[0]?.file ?? '') + ': ' + errorMessage(error) + '. Only lexical checks ran.');
    } finally {
      if (staging) await rm(staging, { recursive: true, force: true }).catch(() => {});
    }
  }
  return { findings, notes };
}

// Project-relative POSIX path, or null when the file is outside the project.
function relativeToRoot(root: string, file: string): string | null {
  const relative = path.relative(root, path.resolve(file));
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return relative.split(path.sep).join('/');
}

async function exists(file: string): Promise<boolean> {
  try { await access(file); return true; } catch { return false; }
}

// A Godot 4.x project must not receive "clean" 3.x scripts, and a project
// without `config_version` cannot be proven to be 3.x. Both facts live in
// project.godot, so it always joins the reported targets when it exists.
async function includeProjectManifest(root: string, relativeFiles: string[]): Promise<void> {
  if (relativeFiles.includes('project.godot')) return;
  if (await exists(path.join(root, 'project.godot'))) relativeFiles.push('project.godot');
}

async function projectRoot(file: string): Promise<string> {
  let current = path.resolve(path.dirname(file));
  while (true) {
    if (await exists(path.join(current, 'project.godot'))) return current;
    const parent = path.dirname(current);
    if (parent === current) return path.resolve(path.dirname(file));
    current = parent;
  }
}

async function findProjectRoot(start: string): Promise<string | null> {
  let current = path.resolve(start);
  while (true) {
    if (await exists(path.join(current, 'project.godot'))) return current;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

async function postCheck(event: HookEvent, files: Map<string, string[]>): Promise<Record<string, unknown>> {
  const existing: string[] = [];
  const deletedRoots = new Map<string, Set<string>>();
  for (const file of files.keys()) {
    const resolved = path.resolve(file);
    if (!isGodotPath(resolved)) continue;
    if (await exists(resolved)) {
      existing.push(resolved);
      continue;
    }
    // A removed script or scene can leave ext_resource, preload, load(), or
    // autoload references dangling, so the whole project re-enters the check.
    if (path.basename(resolved).toLowerCase() === 'project.godot') continue;
    const root = await projectRoot(resolved);
    const relative = relativeToRoot(root, resolved);
    if (!relative) continue;
    const removed = deletedRoots.get(root) ?? new Set<string>();
    removed.add(relative);
    deletedRoots.set(root, removed);
  }
  if (!existing.length && !deletedRoots.size) return { continue: true };
  const groups = new Map<string, string[]>();
  for (const file of existing) {
    const root = await projectRoot(file);
    const relative = relativeToRoot(root, file);
    if (!relative) continue;
    const entries = groups.get(root) ?? [];
    entries.push(relative);
    groups.set(root, entries);
  }
  for (const [root, relativeFiles] of groups) await includeProjectManifest(root, relativeFiles);
  const messages: string[] = [];
  const failures: string[] = [];
  for (const [root, relativeFiles] of groups) {
    const { report, unavailable } = runChecker({ root, files: relativeFiles, timeout: postCheckTimeoutMs });
    if (unavailable) {
      // The write already happened, so blocking on a broken checker only hides
      // the real content. Re-run the lexical rules on the written files instead.
      messages.push('Godot 3.x checker unavailable for ' + relativeFiles.join(', ') + ': ' + unavailable + '. Run it manually.');
      const fallback = new Map<string, string[]>();
      for (const relative of relativeFiles) {
        const text = await readExisting(path.resolve(root, ...relative.split('/')));
        if (text != null) fallback.set(relative, text.split(/\r?\n/));
      }
      for (const finding of violations(fallback)) {
        failures.push(path.basename(finding.file) + ' ' + finding.code + ' - ' + finding.message);
      }
      continue;
    }
    const errors = report?.errors ?? [];
    const warnings = report?.warnings ?? [];
    messages.push(
      'Godot 3.x static check: ' + relativeFiles.join(', ') +
      '; errors=' + errors.length + ', warnings=' + warnings.length +
      (errors.length ? '; ' + errors.slice(0, 3).map((item) => item.code + ' at ' + item.file + ':' + item.line).join(', ') : ''),
    );
    for (const item of errors) failures.push(item.file + ':' + item.line + ':' + item.column + ' ' + item.code + ' - ' + item.message);
  }
  for (const [root, removed] of deletedRoots) {
    const { report, unavailable } = runChecker({ root, files: [], timeout: postCheckTimeoutMs });
    if (unavailable) {
      messages.push('Godot 3.x checker unavailable after removing ' + [...removed].join(', ') + ': ' + unavailable + '. Run it manually.');
      continue;
    }
    const names = [...removed].map((item) => path.posix.basename(item));
    const errors = report?.errors ?? [];
    // Block only on missing-path errors that can result from the removal;
    // unrelated findings in other files stay as notes.
    const related = errors.filter((item) =>
      item.code.endsWith('_PATH') || names.some((name) => item.message.includes(name)),
    );
    messages.push(
      'Godot 3.x reference check after removing ' + [...removed].join(', ') +
      ': errors=' + errors.length + ', related=' + related.length,
    );
    for (const item of related) failures.push(item.file + ':' + item.line + ':' + item.column + ' ' + item.code + ' - ' + item.message);
  }
  if (failures.length) {
    return {
      decision: 'block',
      reason: 'Godot 3.x static check found errors after the write or delete. Fix all of them before continuing:\n' + failures.slice(0, 10).join('\n') + runtimeLimit,
    };
  }
  return { continue: true, hookSpecificOutput: { hookEventName: event.hook_event_name, additionalContext: messages.join('\n') + runtimeLimit } };
}

// Shell tools expose `{ "command": ... }` and no proposed file content. After
// execution, check the named Godot files, or the whole project for patch and
// VCS commands that rewrite files without naming them.
async function shellPostCheck(event: HookEvent): Promise<Record<string, unknown>> {
  const command = String(toolInput(event).command ?? '');
  // A read-only command is not a write event, even when it names a Godot file.
  if (!shellWriteEvidence(command)) return { continue: true };
  if (!shellWritesGodotProject(command)) return { continue: true };
  const files = new Map<string, string[]>();
  for (const token of shellGodotPaths(command)) files.set(resolveToolPath(token, event), []);
  if (files.size) {
    const result = await postCheck(event, files);
    if (result.decision === 'block') return result;
    const hookSpecificOutput = isRecord(result.hookSpecificOutput) ? result.hookSpecificOutput : {};
    const extra = typeof hookSpecificOutput.additionalContext === 'string' ? hookSpecificOutput.additionalContext : '';
    return {
      continue: true,
      hookSpecificOutput: {
        hookEventName: event.hook_event_name,
        additionalContext: 'Shell command referenced Godot files; the static checker ran after execution.\n' + extra,
      },
    };
  }
  const root = await findProjectRoot(event.cwd ? String(event.cwd) : process.cwd());
  if (!root) return { continue: true };
  const { report, unavailable } = runChecker({ root, files: [], timeout: postCheckTimeoutMs });
  if (unavailable) {
    return {
      continue: true,
      hookSpecificOutput: {
        hookEventName: event.hook_event_name,
        additionalContext: 'Godot 3.x checker unavailable after shell write in ' + root + ': ' + unavailable + '. Run it manually.' + runtimeLimit,
      },
    };
  }
  const errors = report?.errors ?? [];
  if (errors.length) {
    return {
      decision: 'block',
      reason:
        'Godot 3.x static check found errors after a shell write. Fix them before continuing:\n' +
        errors.slice(0, 10).map((item) => item.file + ':' + item.line + ':' + item.column + ' ' + item.code + ' - ' + item.message).join('\n') +
        runtimeLimit,
    };
  }
  return {
    continue: true,
    hookSpecificOutput: {
      hookEventName: event.hook_event_name,
      additionalContext:
        'Godot 3.x static check after shell write in ' + root + ': checked=' + (report?.checked ?? []).length +
        ', errors=0, warnings=' + (report?.warnings ?? []).length + '.' + runtimeLimit,
    },
  };
}

/**
 * Judge one Codex-shaped tool event for a Godot 3.x project.
 *
 * Returns the JSON payload the host writes: an allow, a deny, or an allow that
 * carries notes. `installedPluginRoot` points at the plugin directory that
 * holds `scripts/check-godot-3x.ts` and `references/api-3.6.json`.
 */
export async function runGodotGuard(
  event: HookEvent,
  installedPluginRoot: string,
): Promise<Record<string, unknown>> {
  pluginRoot = installedPluginRoot;
  if (event.tool_name === 'Bash') {
    if (event.hook_event_name === 'PreToolUse') {
      const reason = shellWriteReason(toolInput(event).command);
      return reason ? shellDeny(reason) : { continue: true };
    }
    if (event.hook_event_name === 'PostToolUse') return await shellPostCheck(event);
    return { continue: true };
  }
  const files = changedFiles(event);
  if (event.hook_event_name === 'PreToolUse') {
    const lexical = violations(files);
    const findings = lexical.length ? lexical : await manifestViolations(files);
    if (findings.length) return deny(findings);
    const proposed = await reconstructableFiles(event);
    const checked = await preCheck(proposed);
    const notes = checked.notes;
    const skipped = [...files.keys()].filter((file) => isGodotPath(file) && !proposed.has(file));
    if (skipped.length) {
      notes.push('Could not reconstruct the final content of ' + skipped.map((file) => path.basename(file)).join(', ') + '; only lexical checks ran. Re-run the checker after the write.');
    }
    if (checked.findings.length) return deny(checked.findings);
    if (notes.length) {
      return {
        continue: true,
        hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: notes.join('\n') },
      };
    }
    return { continue: true };
  }
  if (event.hook_event_name === 'PostToolUse') return await postCheck(event, files);
  return { continue: true };
}

/** What the guard decided, in the terms a non-Codex host needs. */
export interface GodotGuardOutcome {
  /** The reason the call must be blocked, or `null` when it may proceed. */
  readonly block: string | null;
  /** Text the guard wants the model to see, or `null` when it has nothing to add. */
  readonly context: string | null;
}

/**
 * Read a guard payload without naming the Codex envelope.
 *
 * The payload shape is this module's business; a host that only needs "blocked, and
 * why" or "proceeded, with this note" asks here instead of reaching into
 * `hookSpecificOutput` itself.
 */
export function godotGuardOutcome(payload: Record<string, unknown>): GodotGuardOutcome {
  const specific = typeof payload.hookSpecificOutput === 'object' && payload.hookSpecificOutput !== null
    ? (payload.hookSpecificOutput as Record<string, unknown>)
    : null;
  const reason = specific?.permissionDecision === 'deny' ? specific.permissionDecisionReason : null;
  const text = specific?.additionalContext;
  return {
    block: typeof reason === 'string' && reason.trim() !== '' ? reason.trim() : null,
    context: typeof text === 'string' && text.trim() !== '' ? text.trim() : null,
  };
}
