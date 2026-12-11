#!/usr/bin/env node
/*
 * Deterministic Godot 4.x guard for AzSkills.
 *
 * Checks project files, GDScript, and scenes against the bundled official
 * Godot 4.7.2 API index, and enforces the 4.x call rules that the engine
 * itself rejects or warns about: super on engine-dispatched callbacks, await,
 * Callable connections, annotations, typed collections, and removed 3.x
 * symbols. Static analysis cannot prove runtime semantics, so this tool
 * reports what it verified and what still needs a real engine run.
 *
 * Usage:
 *   node check-godot-4x.ts --root <project> [--api <api-4.7.2.json>]
 *     [--overlay <dir>] [--files a.gd,b.tscn] [--json] [--strict] [--self-test]
 *
 * Every Godot file under --root is read so inheritance chains, signals, and
 * `res://` targets resolve project-wide; --files only selects which files may
 * produce findings. --overlay points at a directory that holds proposed
 * contents at paths relative to --root, so a write can be checked before it
 * lands without copying the project.
 *
 * Exit codes: 0 clean, 1 errors found, 2 usage or index failure.
 */

import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { errorMessage } from './runtime.ts';

interface ApiClassEntry {
  inherits?: string | null;
  methods?: string[];
  properties?: string[];
  signals?: string[];
  constants?: string[];
  vararg?: string[];
  virtual?: string[];
}

interface ApiIndexData {
  engineVersion?: string;
  keywords?: string[];
  annotations?: string[];
  builtinFunctions?: string[];
  builtinTypes?: string[];
  classes?: Record<string, ApiClassEntry>;
}

interface Issue {
  file: string;
  line: number;
  column: number;
  code: string;
  message: string;
  hint: string | null;
}

interface Report {
  errors: Issue[];
  warnings: Issue[];
  checked: string[];
  verified: string[];
}

interface ProjectScriptRecord {
  file: string;
  classNames: Set<string>;
  methods: Set<string>;
  signals: Set<string>;
  extendsTarget: string | null;
  aliases: Map<string, string>;
}

interface UnresolvedBase {
  file: string;
  target: string;
}

interface Ancestry {
  methods: Set<string>;
  ancestorMethods: Set<string>;
  signals: Set<string>;
  classNames: Set<string>;
  engineBases: string[];
  unresolved: UnresolvedBase[];
}

interface CheckContext {
  projectClasses: Set<string>;
  index: ProjectIndex;
}

interface GodotFileEntry {
  rootFile: string | null;
  overlayFile: string | null;
}

interface RunCheckOptions {
  root: string;
  overlay: string | null;
  apiPath: string;
  files: string[];
  strict: boolean;
}

interface RunCheckResult {
  report: Report;
  targets: string[];
}

interface MemberCallRule {
  pattern: RegExp;
  code: string;
  message: string;
  hint: string;
  skipWhenProjectMethod?: string;
}

interface Fixture {
  name: string;
  files: Record<string, string>;
  overlay?: Record<string, string>;
  files_filter?: string[];
  expect: 'pass' | 'fail';
  expectCodes?: string[];
  absentFromReport?: string[];
  strict?: boolean;
}

interface ScriptFunction {
  name: string;
  offset: number;
  indent: number;
  isStatic: boolean;
}

interface SuperCall {
  offset: number;
  callee: string;
  inside: string | null;
}

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const defaultApi = path.join(scriptDirectory, '..', 'references', 'godot-4x', 'api-4.7.2.json');
// Directories that never contain project scripts.
const ignoredDirectories = new Set(['.git', '.godot', '.import', 'node_modules']);
// Third-party add-ons are indexed for context but are not reported by default.
const unreportedDirectories = new Set(['addons']);
const gdExtensions = new Set(['.gd']);
const sceneExtensions = new Set(['.tscn', '.escn']);

// Godot 3.x names that Godot 4.x renamed or removed. A dotted use is
// unambiguous, but an extends target or type name could be a project class, so
// the caller resolves project classes before reporting.
const threeXClasses: Record<string, string> = {
  Spatial: 'Node3D',
  KinematicBody: 'CharacterBody3D',
  KinematicBody2D: 'CharacterBody2D',
  MeshInstance: 'MeshInstance3D',
  Camera: 'Camera3D',
  RigidBody: 'RigidBody3D',
  StaticBody: 'StaticBody3D',
  Area: 'Area3D',
  RayCast: 'RayCast3D',
  CollisionShape: 'CollisionShape3D',
  CollisionPolygon: 'CollisionPolygon3D',
  Position3D: 'Marker3D',
  Light: 'Light3D',
  OmniLight: 'OmniLight3D',
  SpotLight: 'SpotLight3D',
  DirectionalLight: 'DirectionalLight3D',
  SpatialMaterial: 'StandardMaterial3D',
  Sprite: 'Sprite2D',
  AnimatedSprite: 'AnimatedSprite2D',
  Particles2D: 'GPUParticles2D',
  Light2D: 'PointLight2D',
  Skeleton: 'Skeleton3D',
  BoneAttachment: 'BoneAttachment3D',
  SoftBody: 'SoftBody3D',
  VehicleBody: 'VehicleBody3D',
  VehicleWheel: 'VehicleWheel3D',
  File: 'FileAccess',
  Directory: 'DirAccess',
  OS: 'DisplayServer for display/window calls',
  VisualServer: 'RenderingServer',
  Physics2DServer: 'PhysicsServer2D',
  PhysicsServer: 'PhysicsServer3D',
  Navigation2DServer: 'NavigationServer2D',
  NavigationServer: 'NavigationServer3D',
  Geometry: 'Geometry2D or Geometry3D',
};

// 3.x global functions that 4.x removed or renamed. Every name here was
// checked against the 4.7 index and a real 4.7.2 parse; `randf` and
// `is_instance_valid` still exist, so they are absent.
const removedGlobals: Record<string, string> = {
  rand_range: 'randf_range() or randi_range()',
  deg2rad: 'deg_to_rad()',
  rad2deg: 'rad_to_deg()',
  stepify: 'snappedf() or snappedi()',
  linear2db: 'linear_to_db()',
  db2linear: 'db_to_linear()',
  str2var: 'str_to_var()',
  var2str: 'var_to_str()',
  var2bytes: 'var_to_bytes()',
  bytes2var: 'bytes_to_var()',
  to_json: 'JSON.stringify()',
  parse_json: 'JSON.parse_string()',
};

// 3.x member methods that 4.x renamed. No 4.7 class defines the old name, so a
// dotted call is unambiguous unless the project declares it.
const removedMethods: Record<string, string> = {
  update: 'queue_redraw() for a CanvasItem draw request',
  get_world: 'get_world_3d() or get_world_2d()',
  get_canvas: 'get_canvas_item()',
  interpolate_property: 'Tween.tween_property()',
  interpolate_callback: 'Tween.tween_callback()',
  is_a: 'is_instance_of() or the `is` operator',
};

// 3.x calls that still parse in 4.7.2 but resolve to nothing at runtime, or
// resolve to a different object. They are warnings, not errors: the engine
// accepts the syntax, so only the API-level meaning changed.
const deprecatedRuntimeCalls: readonly MemberCallRule[] = [
  {
    pattern: /\.\s*instance\s*\(/g,
    code: 'GODOT3_RUNTIME_METHOD',
    message: 'Godot 3.x `PackedScene.instance()`',
    hint: 'Godot 4.x uses `instantiate()`.',
    skipWhenProjectMethod: 'instance',
  },
  {
    pattern: /\bchange_scene\s*\(/g,
    code: 'GODOT3_RUNTIME_METHOD',
    message: 'Godot 3.x `change_scene()`',
    hint: 'Godot 4.x uses `change_scene_to_file()` or `change_scene_to_packed()`.',
    skipWhenProjectMethod: 'change_scene',
  },
];

// 3.x global names that 4.x renamed. `Function()` resolves the constructor,
// so `PoolByteArray()` is a parse error, while a shadowing local such as
// `var File = 1` is legal and must not be reported.
const removedGlobalTypes: Record<string, string> = {
  PoolByteArray: 'PackedByteArray',
  PoolIntArray: 'PackedInt32Array',
  PoolRealArray: 'PackedFloat32Array',
  PoolStringArray: 'PackedStringArray',
  PoolVector2Array: 'PackedVector2Array',
  PoolVector3Array: 'PackedVector3Array',
  PoolColorArray: 'PackedColorArray',
  Quat: 'Quaternion',
};

// 3.x value methods that 4.x renamed on the type itself.
const removedValueMethods: readonly MemberCallRule[] = [
  {
    pattern: /\.\s*linear_interpolate\s*\(/g,
    code: 'GODOT3_METHOD',
    message: 'Godot 3.x value `.linear_interpolate()`',
    hint: '4.x uses `.lerp()` on Vector2, Vector3, Color, and the other value types.',
    skipWhenProjectMethod: 'linear_interpolate',
  },
];

// 3.x singleton members that moved to a server or a different class in 4.x.
const removedSingletonMembers: Record<string, string> = {
  'OS.window_size': 'DisplayServer.window_get_size()',
  'OS.get_window_size': 'DisplayServer.window_get_size()',
  'OS.set_window_size': 'DisplayServer.window_set_size()',
  'OS.window_fullscreen': 'DisplayServer.window_set_mode()',
};

// 3.x project settings that 4.x renamed. Only names no 4.x project uses.
const threeXSettings: Record<string, string> = {
  'display/window/size/width': 'display/window/size/viewport_width',
  'display/window/size/height': 'display/window/size/viewport_height',
  'rendering/quality/filters/msaa': 'rendering/anti_aliasing/quality/msaa_2d and msaa_3d',
  'rendering/quality/depth/hdr': 'rendering/viewport/hdr_2d',
  'mono/project/assembly_name': 'dotnet/project/assembly_name',
};

// 3.x resource types that no longer load in a 4.x scene or script.
const removedResourceTypes = new Set([
  'SpatialMaterial',
  'ShaderMaterial3D',
  'CubeMesh',
  'SphereMesh',
  'PlaneMesh',
  'CapsuleMesh',
  'PrismMesh',
  'QuadMesh',
  'DynamicFont',
  'DynamicFontData',
  'StreamTexture',
  'GradientTexture',
  'NoiseTexture',
  'OpenSimplexNoise',
  'ViewportTexture',
]);

// Top-level namespaces whose child keys are defined by the project itself.
const projectDefinedSettings = new Set(['autoload', 'input', 'editor_plugins', 'shader_globals', 'remap']);

// Virtual callbacks the 4.x engine dispatches. The index's `virtual` lists are
// the authority; this set is the fallback for a class that is not in a chain.
const fallbackVirtuals = new Set([
  '_init',
  '_ready',
  '_process',
  '_physics_process',
  '_enter_tree',
  '_exit_tree',
  '_notification',
  '_input',
  '_unhandled_input',
  '_unhandled_key_input',
  '_shortcut_input',
  '_gui_input',
  '_draw',
  '_integrate_forces',
  '_input_event',
]);

class UsageError extends Error {}

function valueOf(args: readonly string[], flag: string): string | null {
  const index = args.indexOf(flag);
  if (index < 0) return null;
  const value = args[index + 1];
  if (!value || value.startsWith('--')) throw new UsageError(flag + ' requires a value');
  return value;
}

function lineStarts(text: string): number[] {
  const starts = [0];
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '\n') starts.push(index + 1);
  }
  return starts;
}

function locate(starts: readonly number[], offset: number): { line: number; column: number } {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    const start = starts[middle];
    if (start !== undefined && start <= offset) low = middle;
    else high = middle - 1;
  }
  return { line: low + 1, column: offset - (starts[low] ?? 0) + 1 };
}

function normalizeRelative(value: string): string {
  const normalized = path.posix.normalize(String(value).split(path.sep).join('/'));
  return normalized.replace(/^\.\//, '');
}

// Blank out comments and string bodies so token checks only see real code.
// GDScript 4.x strings may be single-quoted, double-quoted, or triple-quoted,
// with an optional `&`/`^`/`r` StringName/NodePath prefix, and triple-quoted
// strings may span lines. Every character is replaced in place, so offsets in
// the mask are the offsets of the original text.
function maskCommentsAndStrings(text: string): string {
  let output = '';
  let state = 'code';
  let quote = '';
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const triple = text.slice(index, index + 3);
    if (state === 'code') {
      if (char === '#') {
        state = 'comment';
        output += ' ';
        continue;
      }
      if (triple === '"""' || triple === "'''") {
        quote = triple;
        state = 'string';
        output += triple;
        index += 2;
        continue;
      }
      if (char === '"' || char === "'") {
        quote = char;
        state = 'string';
        output += char;
        continue;
      }
      output += char;
      continue;
    }
    if (state === 'comment') {
      if (char === '\n') {
        state = 'code';
        output += char;
      } else output += ' ';
      continue;
    }
    if (char === '\\') {
      output += '  ';
      index += 1;
      continue;
    }
    if (quote.length === 3 ? triple === quote : char === quote) {
      state = 'code';
      output += quote;
      if (quote.length === 3) index += 2;
      quote = '';
      continue;
    }
    output += char === '\n' ? '\n' : ' ';
  }
  return output;
}

class ApiIndex {
  readonly data: ApiIndexData;
  readonly classes: Record<string, ApiClassEntry>;
  readonly builtins: Set<string>;
  readonly keywords: Set<string>;
  readonly annotations: Set<string>;
  readonly builtinTypes: Set<string>;
  readonly ownersByMethod: Map<string, string[]>;
  readonly projectSettings: Set<string>;
  readonly settingNamespaces: Set<string>;
  readonly globalMethods: Set<string>;

  constructor(data: ApiIndexData) {
    this.data = data;
    this.classes = data.classes ?? {};
    this.builtins = new Set(data.builtinFunctions ?? []);
    this.keywords = new Set(data.keywords ?? []);
    this.annotations = new Set(data.annotations ?? []);
    this.builtinTypes = new Set(data.builtinTypes ?? []);
    this.ownersByMethod = new Map<string, string[]>();
    for (const [name, entry] of Object.entries(this.classes)) {
      for (const method of entry.methods ?? []) {
        const owners = this.ownersByMethod.get(method);
        if (!owners) this.ownersByMethod.set(method, [name]);
        else owners.push(name);
      }
    }
    this.projectSettings = new Set(this.classes.ProjectSettings?.properties ?? []);
    this.settingNamespaces = new Set(
      [...this.projectSettings].map((key) => key.split('/')[0] ?? ''),
    );
    this.globalMethods = new Set(this.classes['@GlobalScope']?.methods ?? []);
  }

  hasClass(name: string): boolean {
    return Boolean(this.classes[name]);
  }

  hasMethod(name: string): boolean {
    return this.ownersByMethod.has(name);
  }

  chain(className: string): string[] {
    const names: string[] = [];
    let current = className;
    const seen = new Set<string>();
    while (current && this.classes[current] && !seen.has(current)) {
      names.push(current);
      seen.add(current);
      current = this.classes[current]?.inherits ?? '';
    }
    return names;
  }

  hasMember(className: string, member: string): boolean {
    for (const name of this.chain(className)) {
      const entry = this.classes[name];
      if (!entry) continue;
      const lists: (string[] | undefined)[] = [
        entry.methods,
        entry.properties,
        entry.signals,
        entry.constants,
      ];
      if (lists.some((list) => (list ?? []).includes(member))) return true;
    }
    return false;
  }

  isVirtual(className: string, name: string): boolean {
    for (const entry of this.chain(className)) {
      if ((this.classes[entry]?.virtual ?? []).includes(name)) return true;
    }
    return fallbackVirtuals.has(name);
  }

  // The engine-dispatched callback names a class chain can define. `_set`,
  // `_get`, and `_get_property_list` are dispatched too but are declared as
  // ordinary methods in the reference, so they are added explicitly.
  virtualNames(className: string): Set<string> {
    const names = new Set<string>(fallbackVirtuals);
    names.add('_set');
    names.add('_get');
    names.add('_get_property_list');
    for (const entry of this.chain(className)) {
      for (const name of this.classes[entry]?.virtual ?? []) names.add(name);
    }
    return names;
  }
}

// Project-wide symbol index. `extends "res://Base.gd"` and methods or signals
// declared by a base script only exist in another file, so a single-file check
// reports valid 4.x code as broken. The index resolves script paths,
// `class_name` owners, `preload` aliases, and inheritance chains without
// copying the project.
class ProjectIndex {
  readonly root: string;
  readonly api: ApiIndex;
  // Keyed by project-relative POSIX path so overlay and real files agree.
  readonly scripts: Map<string, ProjectScriptRecord>;
  readonly scenes: Set<string>;
  readonly classOwners: Map<string, string>;
  readonly classNames: Set<string>;
  readonly autoloads: Set<string>;
  readonly autoloadPaths: Map<string, string>;

  constructor(root: string, api: ApiIndex) {
    this.root = root;
    this.api = api;
    this.scripts = new Map<string, ProjectScriptRecord>();
    this.scenes = new Set<string>();
    this.classOwners = new Map<string, string>();
    this.classNames = new Set<string>();
    this.autoloads = new Set<string>();
    this.autoloadPaths = new Map<string, string>();
  }

  addScript(relativePath: string, text: string): void {
    const rel = normalizeRelative(relativePath);
    const record: ProjectScriptRecord = {
      file: rel,
      classNames: new Set<string>(),
      methods: new Set<string>(),
      signals: new Set<string>(),
      extendsTarget: null,
      aliases: new Map<string, string>(),
    };
    // The mask keeps every offset identical while blanking comments and string
    // bodies, so keywords are located in the mask and parsed from the text.
    const body = maskCommentsAndStrings(text);
    // Only top-level declarations join the inheritance chain; inner classes
    // may legally reuse a name and must not leak into the parent's surface.
    for (const match of body.matchAll(/^class_name[ \t]+([A-Za-z_]\w*)/gm)) {
      const name = match[1];
      if (name) record.classNames.add(name);
    }
    for (const match of body.matchAll(/^(?:static[ \t]+)?func[ \t]+([A-Za-z_]\w*)/gm)) {
      const name = match[1];
      if (name) record.methods.add(name);
    }
    for (const match of body.matchAll(/^signal[ \t]+([A-Za-z_]\w*)/gm)) {
      const name = match[1];
      if (name) record.signals.add(name);
    }
    const extendsAt = /^extends\b/m.exec(body);
    if (extendsAt) {
      const extendsMatch = /^extends[ \t]+(?:"([^"]+)"|([A-Za-z_][\w.]*))/.exec(text.slice(extendsAt.index));
      if (extendsMatch) record.extendsTarget = extendsMatch[1] ?? extendsMatch[2] ?? null;
    }
    for (const match of body.matchAll(/^(?:const|var)[ \t]+([A-Za-z_]\w*)[ \t]*=[ \t]*preload[ \t]*\(/gm)) {
      const target = /^(?:const|var)[ \t]+[A-Za-z_]\w*[ \t]*=[ \t]*preload[ \t]*\([ \t]*"([^"]+)"/.exec(text.slice(match.index));
      const aliasName = match[1];
      const aliasTarget = target?.[1];
      if (aliasName && aliasTarget) record.aliases.set(aliasName, aliasTarget);
    }
    this.scripts.set(rel, record);
    for (const name of record.classNames) {
      this.classNames.add(name);
      if (!this.classOwners.has(name)) this.classOwners.set(name, rel);
    }
  }

  addProjectGodot(text: string): void {
    let section = '';
    for (const line of text.split(/\r?\n/)) {
      const header = /^\s*\[([^\]]+)\]\s*$/.exec(line);
      if (header) {
        section = (header[1] ?? '').trim();
        continue;
      }
      if (section !== 'autoload') continue;
      const match = /^\s*([A-Za-z_]\w*)\s*=\s*"?(?:\*)?(res:\/\/[^"]+)"?/.exec(line);
      if (!match) {
        const nameOnly = /^\s*([A-Za-z_]\w*)\s*=/.exec(line);
        const name = nameOnly?.[1];
        if (name) this.autoloads.add(name);
        continue;
      }
      const name = match[1];
      const target = match[2];
      if (!name || !target) continue;
      this.autoloads.add(name);
      this.autoloadPaths.set(name, target);
    }
  }

  addScene(relativePath: string): void {
    this.scenes.add(normalizeRelative(relativePath));
  }

  scriptRelative(fromRelative: string, target: string | null): string | null {
    if (!target) return null;
    const alias = this.scripts.get(normalizeRelative(fromRelative))?.aliases.get(target);
    const value = alias ?? target;
    if (value.startsWith('res://')) return normalizeRelative(value.slice('res://'.length));
    if (/\.gd$/i.test(value)) return normalizeRelative(path.posix.join(path.posix.dirname(normalizeRelative(fromRelative)), value));
    return null;
  }

  resolveScript(fromRelative: string, target: string | null): string | null {
    if (!target) return null;
    const direct = this.scriptRelative(fromRelative, target);
    if (direct && this.scripts.has(direct)) return direct;
    return this.classOwners.get(target) ?? null;
  }

  resolveScene(fromRelative: string, target: string | null): string | null {
    if (!target) return null;
    const value = target.startsWith('res://')
      ? target.slice('res://'.length)
      : /\.(?:tscn|escn)$/i.test(target)
        ? path.posix.join(path.posix.dirname(normalizeRelative(fromRelative)), target)
        : null;
    if (!value) return null;
    const relative = normalizeRelative(value);
    return this.scenes.has(relative) ? relative : null;
  }

  ancestry(relativePath: string): Ancestry {
    const methods = new Set<string>();
    const signals = new Set<string>();
    const classNames = new Set<string>();
    // Only the ancestor scripts' methods matter for super: this file's own
    // declarations are not a parent implementation.
    const ancestorMethods = new Set<string>();
    const engineBases: string[] = [];
    const unresolved: UnresolvedBase[] = [];
    const seen = new Set<string>();
    let record = this.scripts.get(normalizeRelative(relativePath));
    let first = true;
    while (record && !seen.has(record.file)) {
      seen.add(record.file);
      for (const name of record.methods) {
        methods.add(name);
        if (!first) ancestorMethods.add(name);
      }
      for (const name of record.signals) signals.add(name);
      for (const name of record.classNames) classNames.add(name);
      first = false;
      if (!record.extendsTarget) break;
      const parent = this.resolveScript(record.file, record.extendsTarget);
      if (!parent) {
        if (this.api.hasClass(record.extendsTarget)) engineBases.push(record.extendsTarget);
        else unresolved.push({ file: record.file, target: record.extendsTarget });
        break;
      }
      record = this.scripts.get(parent);
    }
    return { methods, ancestorMethods, signals, classNames, engineBases, unresolved };
  }
}

function createReport(): Report {
  return { errors: [], warnings: [], checked: [], verified: [] };
}

function addIssue(
  report: Report,
  file: string,
  starts: readonly number[],
  offset: number,
  code: string,
  message: string,
  hint?: string | null,
): void {
  const { line, column } = locate(starts, offset);
  report.errors.push({ file, line, column, code, message, hint: hint ?? null });
}

function addWarning(
  report: Report,
  file: string,
  starts: readonly number[],
  offset: number,
  code: string,
  message: string,
  hint?: string | null,
): void {
  const { line, column } = locate(starts, offset);
  report.warnings.push({ file, line, column, code, message, hint: hint ?? null });
}

function checkGodotVersion(report: Report, file: string, text: string): void {
  const match = /config_version\s*=\s*(\d+)/.exec(text);
  if (!match) {
    addWarning(
      report,
      file,
      lineStarts(text),
      0,
      'MISSING_CONFIG_VERSION',
      'project.godot has no config_version; cannot prove this is a Godot 4.x project',
      'A Godot 4.x project declares `config_version=5`.',
    );
    return;
  }
  const starts = lineStarts(text);
  const version = match[1];
  if (version === '4') {
    addIssue(
      report,
      file,
      starts,
      match.index,
      'GODOT3_PROJECT',
      'config_version=4 is a Godot 3.x project',
      'Godot 4.x projects use `config_version=5`.',
    );
  } else if (version !== '5') {
    addIssue(
      report,
      file,
      starts,
      match.index,
      'UNKNOWN_CONFIG_VERSION',
      'unsupported config_version=' + version,
      'Godot 4.x expects `config_version=5`.',
    );
  } else {
    report.verified.push(file + ': config_version=5');
  }
}

function checkProjectSettings(
  report: Report,
  file: string,
  text: string,
  api: ApiIndex,
): void {
  const lines = text.split('\n');
  const starts = lineStarts(text);
  let section = '';
  lines.forEach((line, index) => {
    const sectionMatch = /^\s*\[([^\]]+)\]\s*$/.exec(line);
    if (sectionMatch) {
      section = (sectionMatch[1] ?? '').trim();
      return;
    }
    const match = /^\s*([A-Za-z0-9_][A-Za-z0-9_.\-/]*)\s*=/.exec(line);
    if (!match) return;
    // Keys before the first [section] are file metadata such as config_version.
    if (!section) return;
    const name = match[1];
    if (!name) return;
    const key = section + '/' + name;
    const offset = (starts[index] ?? 0) + match.index;
    if (projectDefinedSettings.has(key.split('/')[0] ?? '')) return;
    if (Object.hasOwn(threeXSettings, key)) {
      addIssue(
        report,
        file,
        starts,
        offset,
        'GODOT3_PROJECT_SETTING',
        'Godot 3.x project setting ' + key,
        'Use ' + (threeXSettings[key] ?? '') + '.',
      );
      return;
    }
    if (api.projectSettings.has(key)) {
      report.verified.push(file + ': setting ' + key);
      return;
    }
    // The 4.x documentation omits some keys, so only warn when the whole
    // namespace is unknown.
    if (api.settingNamespaces.has(key.split('/')[0] ?? '')) return;
    addWarning(
      report,
      file,
      starts,
      offset,
      'UNKNOWN_PROJECT_SETTING',
      'unknown Godot 4.7 project setting: ' + key,
      'Confirm the key in the 4.x ProjectSettings reference; Godot 3.x setting names are not interchangeable.',
    );
  });
}

function checkAutoloadPaths(
  report: Report,
  file: string,
  text: string,
  index: ProjectIndex,
): void {
  if (!index.autoloadPaths.size) return;
  const lines = text.split('\n');
  const starts = lineStarts(text);
  let section = '';
  lines.forEach((line, lineIndex) => {
    const sectionMatch = /^\s*\[([^\]]+)\]\s*$/.exec(line);
    if (sectionMatch) {
      section = (sectionMatch[1] ?? '').trim();
      return;
    }
    if (section !== 'autoload') return;
    const match = /^\s*([A-Za-z_]\w*)\s*=/.exec(line);
    if (!match) return;
    const name = match[1];
    if (!name) return;
    const target = index.autoloadPaths.get(name);
    if (!target) return;
    const scripted = /\.gd$/i.test(target) ? index.resolveScript(file, target) : null;
    const scene = /\.(?:tscn|escn)$/i.test(target) ? index.resolveScene(file, target) : null;
    const resolvable = /\.(?:gd|tscn|escn)$/i.test(target);
    if (!resolvable || scripted || scene) return;
    addIssue(
      report,
      file,
      starts,
      (starts[lineIndex] ?? 0) + match.index,
      'MISSING_AUTOLOAD_PATH',
      'autoload ' + name + ' targets missing resource ' + target,
      'Godot 4.x reports an autoload load error and the singleton is unavailable when the path is missing.',
    );
  });
}

function checkScene(
  report: Report,
  file: string,
  text: string,
  api: ApiIndex,
  projectClasses: ReadonlySet<string>,
  index: ProjectIndex,
): void {
  const starts = lineStarts(text);
  const header = /\[gd_scene\b([^\]]*)\]/.exec(text);
  if (!header) {
    addIssue(
      report,
      file,
      starts,
      0,
      'MISSING_SCENE_HEADER',
      'scene has no [gd_scene] header',
      'Godot 4.x scenes start with `[gd_scene format=3]`.',
    );
    return;
  }
  const format = /format\s*=\s*(\d+)/.exec(header[1] ?? '');
  if (!format) {
    addIssue(
      report,
      file,
      starts,
      header.index,
      'MISSING_SCENE_FORMAT',
      'scene header has no format',
      'Godot 4.x scenes use `format=3`.',
    );
  } else if (format[1] !== '3') {
    addIssue(
      report,
      file,
      starts,
      header.index,
      'WRONG_SCENE_FORMAT',
      'scene format=' + format[1] + ' is not Godot 4.x',
      'Godot 4.x scenes use `format=3`; format=2 is Godot 3.x.',
    );
  } else {
    report.verified.push(file + ': gd_scene format=3');
  }
  for (const match of text.matchAll(/\[ext_resource\b[^\]]*\]/g)) {
    const attributes = match[0];
    const type = /\btype\s*=\s*"([^"]+)"/.exec(attributes)?.[1];
    const target = /\bpath\s*=\s*"([^"]+)"/.exec(attributes)?.[1];
    if (!type) continue;
    if (removedResourceTypes.has(type) || (Object.hasOwn(threeXClasses, type) && !api.hasClass(type))) {
      addIssue(
        report,
        file,
        starts,
        match.index,
        'GODOT3_SCENE_TYPE',
        'scene uses Godot 3.x resource type ' + type,
        'Use ' + (threeXClasses[type] ?? 'the Godot 4.x equivalent') + ' in 4.x.',
      );
    }
    // A scene cannot load when its ext_resource script is gone. The path is
    // literal in the file, so this is a hard error rather than a guess.
    if (target && /\.gd$/i.test(target) && !index.resolveScript(file, target)) {
      addIssue(
        report,
        file,
        starts,
        match.index,
        'MISSING_SCENE_SCRIPT_PATH',
        'scene ext_resource targets missing script ' + target,
        'Godot 4.x fails to load the scene when an ext_resource path does not exist.',
      );
    }
  }
  for (const match of text.matchAll(/\[node\b[^\]]*\btype\s*=\s*"([^"]+)"[^\]]*\]/g)) {
    const type = match[1];
    if (type === undefined) continue;
    if (api.hasClass(type)) {
      report.verified.push(file + ': node type ' + type);
    } else if (projectClasses.has(type)) {
      report.verified.push(file + ': project class ' + type);
    } else if (Object.hasOwn(threeXClasses, type)) {
      addIssue(
        report,
        file,
        starts,
        match.index,
        'UNKNOWN_SCENE_NODE',
        'scene node type ' + type + ' does not exist in Godot 4.x',
        'Use ' + (threeXClasses[type] ?? 'a Godot 4.x class') + '.',
      );
    } else {
      addWarning(
        report,
        file,
        starts,
        match.index,
        'UNKNOWN_SCENE_NODE',
        'scene node type ' + type + ' is not in the 4.7 index',
        'It may be a script class or an add-on; verify it exists in the project.',
      );
    }
  }
}

// The 3.x GDScript syntax that 4.x removed. A real 4.7.2 parse rejects each
// form, so it is reported as an error with the 4.x replacement.
const removedSyntax: readonly { pattern: RegExp; code: string; message: string; hint: string }[] = [
  {
    pattern: /^[ \t]*tool[ \t]*$/gm,
    code: 'GODOT3_TOOL',
    message: 'Godot 3.x `tool` keyword',
    hint: 'Godot 4.x uses the `@tool` annotation at the top of the script.',
  },
  {
    pattern: /^[ \t]*onready\b/gm,
    code: 'GODOT3_ONREADY',
    message: 'Godot 3.x `onready` keyword',
    hint: 'Godot 4.x uses `@onready`.',
  },
  {
    pattern: /^[ \t]*export\s*\(/gm,
    code: 'GODOT3_EXPORT',
    message: 'Godot 3.x `export(...)`',
    hint: 'Godot 4.x uses `@export`, `@export_range`, and the other export annotations.',
  },
  {
    pattern: /\bsetget[ \t]+[A-Za-z_]\w*/g,
    code: 'GODOT3_SETGET',
    message: 'Godot 3.x `setget`',
    hint: 'Godot 4.x declares `var x: int: set = _set_x, get = _get_x`.',
  },
  {
    pattern: /(^|[^\w.])yield[\s(]/g,
    code: 'GODOT3_YIELD',
    message: 'Godot 3.x `yield`',
    hint: 'Godot 4.x uses `await`.',
  },
  {
    // Only the keyword position matters: `master func f()` is a parse error,
    // while `var master = 1` is an ordinary identifier.
    pattern: /^[ \t]*(?:master|puppet|remote|remotesync|mastersync|puppetsync)[ \t]+(?:func|var)\b/gm,
    code: 'GODOT3_RPC',
    message: 'Godot 3.x RPC keyword',
    hint: 'Godot 4.x uses `@rpc("any_peer", "call_local", "reliable")`.',
  },
  {
    pattern: /^[ \t]*(?:static[ \t]+)?func[ \t]+[A-Za-z_]\w*\([^)]*\)[ \t]*:/gm,
    code: 'GODOT3_RETURN_HINT',
    message: 'Godot 3.x function header without a typed return',
    hint: 'Godot 4.x prefers `func name(args) -> ReturnType:`.',
  },
];

const ternaryPattern = /\?\s*[^:=?\n]+(?:!=|==)?\s*:/g;

// A standalone `.?` before a name is the 3.x base call; 4.x spells it `super.`.
function findDotBaseCalls(mask: string): { index: number; name: string }[] {
  return [...mask.matchAll(/(^|[^\w.])(\.)\s*([A-Za-z_]\w*)\s*\(/gm)]
    // `1.5` is a number literal and `foo().bar()` is a chained member call;
    // only a dot that starts an expression is the 3.x base-call syntax.
    .filter((match) => {
      // match[1] is the character just before the dot; a dot after a call
      // result or a literal is a member access, not a base call.
      const before = mask.slice(0, (match.index ?? 0) + (match[1] ?? '').length).trimEnd();
      const last = before.at(-1) ?? '';
      return !/[\w)\]}"']/.test(last);
    })
    .map((match) => ({
      index: (match.index ?? 0) + (match[1] ?? '').length,
      name: match[3] ?? '',
    }));
}

function collectScriptFunctions(mask: string): ScriptFunction[] {
  const functions: ScriptFunction[] = [];
  for (const match of mask.matchAll(/^([ \t]*)(static[ \t]+)?func[ \t]+([A-Za-z_]\w*)/gm)) {
    const indent = match[1] ?? '';
    const name = match[3];
    if (!name) continue;
    functions.push({
      name,
      offset: match.index ?? 0,
      indent: indent.length,
      isStatic: Boolean(match[2]),
    });
  }
  return functions;
}

function collectSuperCalls(mask: string): SuperCall[] {
  const calls: SuperCall[] = [];
  for (const match of mask.matchAll(/\bsuper\s*[.(]\s*([A-Za-z_]\w*)?/g)) {
    calls.push({
      offset: match.index ?? 0,
      callee: match[1] ?? '',
      inside: null,
    });
  }
  return calls;
}

function enclosingFunction(functions: readonly ScriptFunction[], offset: number): ScriptFunction | null {
  let best: ScriptFunction | null = null;
  for (const fn of functions) {
    if (fn.offset < offset && (!best || fn.offset > best.offset)) best = fn;
  }
  return best;
}

interface SuperContext {
  api: ApiIndex;
  ancestry: Ancestry;
  engineBases: readonly string[];
}

function checkSuperCalls(
  report: Report,
  file: string,
  mask: string,
  starts: readonly number[],
  functions: readonly ScriptFunction[],
  context: SuperContext,
): void {
  // Methods an ancestor script declares; a native method is not enough.
  const baseMethods = new Set<string>(context.ancestry.ancestorMethods);
  const engineVirtual = new Set<string>();
  for (const base of context.engineBases) {
    for (const name of context.api.virtualNames(base)) engineVirtual.add(name);
  }
  for (const call of collectSuperCalls(mask)) {
    const fn = enclosingFunction(functions, call.offset);
    if (fn?.isStatic) {
      addIssue(
        report,
        file,
        starts,
        call.offset,
        'SUPER_IN_STATIC',
        'super is not allowed in a static function',
        'A static function has no instance and no parent instance to call into.',
      );
      continue;
    }
    if (!fn) {
      addIssue(
        report,
        file,
        starts,
        call.offset,
        'SUPER_OUTSIDE_FUNCTION',
        'super call sits outside any function',
        'Call super from inside the overriding method.',
      );
      continue;
    }
    const callee = call.callee;
    if (!callee) continue;
    if (baseMethods.has(callee)) {
      report.verified.push(file + ': super.' + callee + '()');
      continue;
    }
    // A native virtual resolves only when an ancestor script overrides it.
    const isVirtual = engineVirtual.has(callee) || context.api.isVirtual(fn.name, callee);
    if (isVirtual) {
      addIssue(
        report,
        file,
        starts,
        call.offset,
        'SUPER_VIRTUAL',
        'super.' + callee + '() has no ancestor script definition',
        'Godot 4.x dispatches _' +
          callee.replace(/^_/, '') +
          ' itself; call super only when a base script defines it, or the parser fails with "Cannot call the parent class\' virtual function".',
      );
      continue;
    }
    const knownOnBase = context.engineBases.some((base) => context.api.hasMember(base, callee));
    if (knownOnBase) {
      addWarning(
        report,
        file,
        starts,
        call.offset,
        'SUPER_NATIVE_METHOD',
        'super.' + callee + '() targets a native method, not a script override',
        'super calls the parent script implementation; a native method resolves only through an ancestor script that overrides it.',
      );
      continue;
    }
    addIssue(
      report,
      file,
      starts,
      call.offset,
      'SUPER_UNKNOWN',
      'super.' + callee + '() is not found in the base class',
      'Declare ' + callee + '() in an ancestor script, or remove the super call.',
    );
  }
}

function checkVirtualDispatch(
  report: Report,
  file: string,
  mask: string,
  starts: readonly number[],
  functions: readonly ScriptFunction[],
  api: ApiIndex,
  engineBases: readonly string[],
  ancestorMethods: ReadonlySet<string>,
): void {
  // These callbacks run only at the most-derived script level, so an override
  // that skips super loses the base work. `_notification` is the exception:
  // Godot calls every level's implementation itself.
  const singleLevel = new Set(['_init', '_enter_tree', '_exit_tree', '_ready', '_process', '_physics_process']);
  for (const fn of functions) {
    if (!singleLevel.has(fn.name)) continue;
    // Calling super with no ancestor script definition is itself an error, so
    // only warn when there is base work to lose.
    if (!ancestorMethods.has(fn.name)) continue;
    const engineVirtual = engineBases.some((base) => api.isVirtual(base, fn.name));
    if (!engineVirtual) continue;
    const body = mask.slice(fn.offset);
    const next = functions.find((other) => other.offset > fn.offset && other.indent <= fn.indent);
    const end = next ? next.offset : mask.length;
    const slice = body.slice(0, end - fn.offset);
    // `super()` runs the parent's same-named implementation; `super.name()`
    // names it explicitly. Any other super call does not cover this callback.
    const callsBase = new RegExp('\\bsuper\\s*\\(|\\bsuper\\s*\\.\\s*' + fn.name + '\\s*\\(');
    if (callsBase.test(slice)) {
      report.verified.push(file + ': ' + fn.name + '() calls super()');
      continue;
    }
    addWarning(
      report,
      file,
      starts,
      fn.offset,
      'MISSING_SUPER_INIT',
      fn.name + '() overrides a single-level callback without calling super()',
      'Godot 4.x runs ' +
        fn.name +
        '() only at the most-derived script level; call `super()` when an ancestor script defines it, or the base initialization is skipped.',
    );
  }
}

function checkAnnotations(
  report: Report,
  file: string,
  mask: string,
  starts: readonly number[],
  api: ApiIndex,
  functions: readonly ScriptFunction[],
): void {
  const extendsAt = /^[ \t]*extends\b/m.exec(mask);
  for (const match of mask.matchAll(/(^|[^\w.@])(@[A-Za-z_]\w*)/g)) {
    const name = match[2];
    if (!name) continue;
    const offset = (match.index ?? 0) + (match[1] ?? '').length;
    if (!api.annotations.has(name)) {
      addIssue(
        report,
        file,
        starts,
        offset,
        'UNKNOWN_ANNOTATION',
        'unrecognized annotation ' + name,
        'Check the annotation in the Godot 4.7 GDScript reference.',
      );
      continue;
    }
    if (name === '@tool') {
      const before = mask.slice(0, offset);
      const firstStatement = /^(?![ \t]*(?:#|@tool\b|$))[ \t]*(?:class_name|extends)\b/m.exec(before);
      if (extendsAt && extendsAt.index < offset) {
        addIssue(
          report,
          file,
          starts,
          offset,
          'TOOL_AFTER_EXTENDS',
          '@tool must be the first statement',
          'Godot 4.x requires `@tool` before `extends` and `class_name`.',
        );
      } else if (firstStatement) {
        addIssue(
          report,
          file,
          starts,
          offset,
          'TOOL_AFTER_EXTENDS',
          '@tool must be the first statement',
          'Godot 4.x requires `@tool` before `extends` and `class_name`.',
        );
      }
      continue;
    }
    // Member annotations belong to a declaration at class scope. A `func`
    // annotation belongs to the next function, so it is allowed at any indent
    // only when it is not inside another function body.
    if (name === '@onready' || name.startsWith('@export') || name === '@rpc' || name === '@icon') {
      const owner = enclosingFunction(functions, offset);
      if (owner) {
        addIssue(
          report,
          file,
          starts,
          offset,
          'ANNOTATION_IN_FUNCTION',
          name + ' is only valid at class scope',
          'Godot 4.x rejects ' + name + ' inside a function body.',
        );
      }
    }
  }
  // @export requires a type or an inferable initializer.
  for (const match of mask.matchAll(/@export\b(?![\w_])/g)) {
    const rest = mask.slice((match.index ?? 0) + match[0].length);
    const declaration = /^[ \t]*var[ \t]+([A-Za-z_]\w*)[ \t]*([:=]?)/.exec(rest);
    if (!declaration) continue;
    if (declaration[2] === '') {
      addIssue(
        report,
        file,
        starts,
        match.index ?? 0,
        'EXPORT_WITHOUT_TYPE',
        '@export needs a type or an initializer on ' + (declaration[1] ?? 'the variable'),
        'Write `@export var name: Type` or `@export var name := value`.',
      );
    }
  }
}

function checkTypedCollections(
  report: Report,
  file: string,
  mask: string,
  starts: readonly number[],
  api: ApiIndex,
  declaredClasses: ReadonlySet<string>,
): void {
  const isKnownType = (name: string): boolean =>
    api.hasClass(name) || api.builtinTypes.has(name.toUpperCase()) || declaredClasses.has(name);
  for (const match of mask.matchAll(/\b(Array|Dictionary)\s*\[/g)) {
    const container = match[1];
    if (!container) continue;
    const open = (match.index ?? 0) + match[0].length;
    const close = mask.indexOf(']', open);
    if (close < 0) continue;
    const inner = mask.slice(open, close);
    const parts = inner.split(',').map((part) => part.trim()).filter(Boolean);
    if (container === 'Array' && parts.length !== 1) {
      addIssue(
        report,
        file,
        starts,
        match.index ?? 0,
        'TYPED_ARRAY_ARITY',
        'Array[] takes exactly one element type',
        'Use `Array[ElementType]`; a dictionary uses `Dictionary[Key, Value]`.',
      );
      continue;
    }
    if (container === 'Dictionary' && parts.length !== 2) {
      addIssue(
        report,
        file,
        starts,
        match.index ?? 0,
        'TYPED_DICTIONARY_ARITY',
        'Dictionary[] takes exactly two types',
        'Use `Dictionary[KeyType, ValueType]`.',
      );
      continue;
    }
    for (const part of parts) {
      const base = part.replace(/\[.*$/, '').trim();
      if (!base || isKnownType(base)) continue;
      addWarning(
        report,
        file,
        starts,
        open + inner.indexOf(part),
        'UNKNOWN_TYPE',
        'typed collection element type ' + base + ' is not a known 4.7 type',
        'Verify the type name; a typo is a parse error in Godot 4.x.',
      );
    }
  }
}

function checkRemovedClasses(
  report: Report,
  file: string,
  mask: string,
  starts: readonly number[],
  api: ApiIndex,
  declaredClasses: ReadonlySet<string>,
  declaredVariables: ReadonlySet<string>,
): void {
  for (const [name, replacement] of Object.entries(threeXClasses)) {
    if (api.hasClass(name)) continue;
    // A project may legitimately own a class with the same short name.
    if (declaredClasses.has(name)) continue;
    // `var File = 1` shadows the removed class name without using it.
    if (declaredVariables.has(name)) continue;
    const pattern = new RegExp('(^|[^\\w.])' + name + '\\b', 'g');
    for (const match of mask.matchAll(pattern)) {
      // `$Sprite` names a node, not the removed class, and `X.y()` is a real
      // use; every other bare identifier is too.
      if ((mask[match.index ?? 0] ?? '') === '$') continue;
      addIssue(
        report,
        file,
        starts,
        (match.index ?? 0) + (match[1] ?? '').length,
        'GODOT3_CLASS',
        'Godot 3.x class name ' + name,
        'Use ' + replacement + ' in Godot 4.x.',
      );
    }
  }
  for (const [name, replacement] of Object.entries(removedGlobalTypes)) {
    const pattern = new RegExp('(^|[^\\w.])' + name + '\\b(?!\\s*=[^=])', 'g');
    for (const match of mask.matchAll(pattern)) {
      if (declaredVariables.has(name)) continue;
      addIssue(
        report,
        file,
        starts,
        (match.index ?? 0) + (match[1] ?? '').length,
        'GODOT3_TYPE',
        'Godot 3.x type ' + name,
        'Use ' + replacement + ' in Godot 4.x.',
      );
    }
  }
}

const statementKeywords: ReadonlySet<string> = new Set([
  'func',
  'if',
  'elif',
  'while',
  'for',
  'match',
  'return',
  'await',
  'preload',
  'load',
  'var',
  'const',
  'signal',
  'class',
  'assert',
  'static',
  'namespace',
  'trait',
  'when',
]);

function checkCalls(
  report: Report,
  file: string,
  mask: string,
  starts: readonly number[],
  api: ApiIndex,
  declaredClasses: ReadonlySet<string>,
  customMethods: ReadonlySet<string>,
  engineBases: readonly string[],
): void {
  // Unqualified calls can reach any method of the script's engine ancestry
  // (`get_tree()`, `quit()`, `connect()`), so collect that surface once.
  const selfMethods = new Set<string>();
  for (const base of engineBases) {
    for (const name of api.chain(base)) {
      for (const method of api.classes[name]?.methods ?? []) selfMethods.add(method);
    }
  }
  for (const match of mask.matchAll(/([A-Za-z_][\w.]*)\s*\(/g)) {
    const raw = match[1];
    if (!raw) continue;
    const parts = raw.split('.');
    const callee = parts.at(-1);
    if (!callee) continue;
    const qualifier = parts.length > 1 ? parts.at(-2) : null;
    const calleeOffset = (match.index ?? 0) + raw.length - callee.length;
    const before = mask.slice(0, match.index ?? 0);
    // `@export_range(` is an annotation, not a call.
    if (before.trimEnd().endsWith('@')) continue;
    // `func f(` declares a function; it does not call one.
    if (/\bfunc\s+$/.test(before)) continue;
    // `new()` is the constructor GDScript offers on every class.
    if (callee === 'new') continue;
    if (api.keywords.has(callee)) continue;
    if (statementKeywords.has(callee)) continue;
    if (Object.hasOwn(removedGlobals, callee) && !api.globalMethods.has(callee) && !customMethods.has(callee)) {
      addIssue(
        report,
        file,
        starts,
        calleeOffset,
        'GODOT3_GLOBAL',
        'Godot 3.x global function ' + callee + '()',
        'Use ' + (removedGlobals[callee] ?? '') + ' in Godot 4.x.',
      );
      continue;
    }
    // `api.hasMethod` sees the whole class tree, so `update()` on an
    // ImageTexture would hide the CanvasItem rename. Only the name matters
    // here: no 4.x class defines the 3.x name on the intended receiver.
    if (Object.hasOwn(removedMethods, callee) && !customMethods.has(callee)) {
      addIssue(
        report,
        file,
        starts,
        calleeOffset,
        'GODOT3_METHOD',
        'Godot 3.x method ' + callee + '()',
        'Use ' + (removedMethods[callee] ?? '') + ' in Godot 4.x.',
      );
      continue;
    }
    if (qualifier && api.hasClass(qualifier)) {
      if (api.hasMember(qualifier, callee)) {
        report.verified.push(file + ': ' + qualifier + '.' + callee);
      } else if (api.hasMethod(callee)) {
        addIssue(
          report,
          file,
          starts,
          calleeOffset,
          'UNKNOWN_STATIC_METHOD',
          callee + '() does not exist on ' + qualifier + ' in Godot 4.7',
          'It belongs to ' +
            (api.ownersByMethod.get(callee) ?? []).slice(0, 3).join(', ') +
            '; check the receiver.',
        );
      } else if (!customMethods.has(callee)) {
        addWarning(
          report,
          file,
          starts,
          calleeOffset,
          'UNKNOWN_METHOD',
          'method ' + callee + '() is not in the 4.7 index',
          'It may be defined in this project; otherwise it is a Godot 3.x or mistyped symbol.',
        );
      }
      continue;
    }
    if (qualifier || callee === 'new') continue;
    // A dot before the name makes this a chained member call such as
    // `get_tree().create_timer(...)`; the receiver is checked elsewhere.
    if (before.trimEnd().endsWith('.')) continue;
    if (selfMethods.has(callee)) continue;
    if (api.globalMethods.has(callee) || api.builtins.has(callee)) continue;
    // `char()` is registered internally as `_char`.
    if (api.builtins.has('_' + callee)) continue;
    if (customMethods.has(callee) || declaredClasses.has(callee) || api.builtinTypes.has(callee.toUpperCase())) continue;
    if (callee[0] === callee[0]?.toUpperCase()) continue;
    addWarning(
      report,
      file,
      starts,
      calleeOffset,
      'UNKNOWN_GLOBAL_FUNCTION',
      'global function ' + callee + '() is not in the 4.7 index',
      'Verify the function name; Godot 4.x renamed several 3.x globals.',
    );
  }
}

function checkMemberCalls(
  report: Report,
  file: string,
  mask: string,
  starts: readonly number[],
  customMethods: ReadonlySet<string>,
): void {
  for (const rule of removedValueMethods) {
    for (const match of mask.matchAll(rule.pattern)) {
      if (rule.skipWhenProjectMethod && customMethods.has(rule.skipWhenProjectMethod)) continue;
      addIssue(report, file, starts, match.index ?? 0, rule.code, rule.message, rule.hint);
    }
  }
  // These calls still parse in 4.x, so the finding is a warning: only the
  // meaning of the call changed.
  for (const rule of deprecatedRuntimeCalls) {
    for (const match of mask.matchAll(rule.pattern)) {
      if (rule.skipWhenProjectMethod && customMethods.has(rule.skipWhenProjectMethod)) continue;
      addWarning(report, file, starts, match.index ?? 0, rule.code, rule.message, rule.hint);
    }
  }
  for (const [member, replacement] of Object.entries(removedSingletonMembers)) {
    const [owner, property] = member.split('.');
    if (!owner || !property) continue;
    const pattern = new RegExp('\\b' + owner + '\\s*\\.\\s*' + property + '\\b', 'g');
    for (const match of mask.matchAll(pattern)) {
      addIssue(
        report,
        file,
        starts,
        match.index ?? 0,
        'GODOT3_SINGLETON_MEMBER',
        'Godot 3.x singleton member ' + member,
        'Use ' + replacement + ' in Godot 4.x.',
      );
    }
  }
  // A lone `?` followed by a `:` is the 3.x ternary, `a ? b : c`, which the
  // 4.x parser rejects in favour of `b if a else c`.
  for (const match of mask.matchAll(ternaryPattern)) {
    addIssue(
      report,
      file,
      starts,
      match.index ?? 0,
      'GODOT3_TERNARY',
      'Godot 3.x ternary `?:`',
      'Godot 4.x writes `value_if_true if condition else value_if_false`.',
    );
  }
}

function checkSignalTargets(
  report: Report,
  file: string,
  text: string,
  mask: string,
  starts: readonly number[],
  api: ApiIndex,
  baseClasses: readonly string[],
  customMethods: ReadonlySet<string>,
  declaredSignals: ReadonlySet<string>,
): void {
  // 3.x form: connect("signal", self, "method").
  for (const match of mask.matchAll(/\bconnect\s*\(/g)) {
    const slice = text.slice(match.index ?? 0);
    const parsed = /^connect\s*\(\s*"([A-Za-z_]\w*)"\s*,\s*(self|"[^"]*"|[A-Za-z_][\w.]*)\s*,\s*"([A-Za-z_]\w*)"/.exec(slice);
    if (!parsed) continue;
    // `connect("signal", Callable(...))` has no third string argument, so the
    // parsed shape above is the only 3.x form.
    addIssue(
      report,
      file,
      starts,
      match.index ?? 0,
      'GODOT3_CONNECT',
      'Godot 3.x connect() with a target object and method name',
      'Godot 4.x connects Callables: `signal_name.connect(_on_signal)` or `connect("signal", Callable(self, "method"))`.',
    );
  }
  // 4.x form: connect("name", Callable(self, "method")) or name.connect(method).
  const connectTargets = /(?:connect\s*\(\s*"[^"]*"\s*,\s*Callable\s*\(\s*self\s*,\s*"([A-Za-z_]\w*)")|(?:\.connect\s*\(\s*([A-Za-z_]\w*)\b)/g;
  for (const match of mask.matchAll(connectTargets)) {
    const method = match[1] ?? match[2];
    if (!method) continue;
    if (customMethods.has(method)) continue;
    if (baseClasses.some((name) => api.hasMember(name, method))) continue;
    addIssue(
      report,
      file,
      starts,
      match.index ?? 0,
      'UNKNOWN_SIGNAL_TARGET',
      'connect() targets missing method ' + method + '() on self',
      'Declare ' + method + '() in this script or a base script; Godot 4.x reports an undeclared identifier at parse time.',
    );
  }
  // 4.x emit form: signal_name.emit(...).
  for (const match of mask.matchAll(/\b([A-Za-z_]\w*)\s*\.\s*emit\s*\(/g)) {
    const signal = match[1];
    if (!signal) continue;
    if (declaredSignals.has(signal)) {
      report.verified.push(file + ': ' + signal + '.emit()');
      continue;
    }
    if (baseClasses.some((name) => api.classes[name]?.signals?.includes(signal))) continue;
    addIssue(
      report,
      file,
      starts,
      match.index ?? 0,
      'UNDECLARED_SIGNAL',
      signal + '.emit() names undeclared signal ' + signal,
      'Declare `signal ' + signal + '` in this script or a base script; Godot 4.x cannot emit an undeclared signal.',
    );
  }
  // 3.x emit form: emit_signal("name").
  for (const match of mask.matchAll(/\bemit_signal\s*\(\s*"([A-Za-z_]\w*)"/g)) {
    const signal = match[1];
    if (!signal) continue;
    if (!declaredSignals.has(signal) && !baseClasses.some((name) => api.classes[name]?.signals?.includes(signal))) {
      addIssue(
        report,
        file,
        starts,
        match.index ?? 0,
        'UNDECLARED_SIGNAL',
        'emit_signal() names undeclared signal ' + signal,
        'Declare `signal ' + signal + '`; prefer `' + signal + '.emit()` in Godot 4.x.',
      );
      continue;
    }
    addWarning(
      report,
      file,
      starts,
      match.index ?? 0,
      'GODOT3_EMIT',
      'emit_signal() is the Godot 3.x form',
      'Godot 4.x prefers `' + signal + '.emit()`.',
    );
  }
}

function godotResourceExists(index: ProjectIndex, file: string, target: string): boolean {
  if (/\.gd$/i.test(target)) return Boolean(index.resolveScript(file, target));
  if (/\.(?:tscn|escn)$/i.test(target)) return Boolean(index.resolveScene(file, target));
  return true;
}

function checkRuntimePath(
  report: Report,
  file: string,
  starts: readonly number[],
  index: ProjectIndex,
  offset: number,
  target: string,
  fnName: string,
  code: string,
): void {
  if (!/\.(?:gd|tscn|escn)$/i.test(target)) return;
  if (godotResourceExists(index, file, target)) return;
  addIssue(
    report,
    file,
    starts,
    offset,
    code,
    fnName + '() targets missing resource ' + target,
    fnName === 'preload'
      ? '4.x resolves preload at parse time, so a missing path is a hard parse error.'
      : 'Godot 4.x load() returns null at runtime when the path is missing; fix the res:// path or load user:// data.',
  );
}

function checkScriptPaths(
  report: Report,
  file: string,
  text: string,
  mask: string,
  starts: readonly number[],
  index: ProjectIndex,
): void {
  for (const match of mask.matchAll(/^[ \t]*extends\b/gm)) {
    const slice = text.slice(match.index ?? 0);
    const parsed = /^[ \t]*extends[ \t]+"([^"]+)"/.exec(slice);
    const target = parsed?.[1];
    if (!target) continue;
    if (!/\.gd$/i.test(target)) continue;
    if (index.resolveScript(file, target)) continue;
    addIssue(
      report,
      file,
      starts,
      match.index ?? 0,
      'MISSING_EXTENDS_PATH',
      'extends targets missing script ' + target,
      'Godot 4.x fails to load the script when the base path does not exist.',
    );
  }
  for (const match of mask.matchAll(/\bpreload\s*\(/g)) {
    const parsed = /^preload\s*\(\s*"([^"]+)"/.exec(text.slice(match.index ?? 0));
    const target = parsed?.[1];
    if (!target) continue;
    checkRuntimePath(report, file, starts, index, match.index ?? 0, target, 'preload', 'MISSING_PRELOAD_PATH');
  }
  // Only the global load() is a resource lookup; `object.load(path)` belongs to
  // whatever type owns it (ConfigFile, custom loader) and has other semantics.
  for (const match of mask.matchAll(/(?<![\w.])load\s*\(/g)) {
    const parsed = /^load\s*\(\s*"([^"]+)"/.exec(text.slice(match.index ?? 0));
    const target = parsed?.[1];
    if (!target) continue;
    checkRuntimePath(report, file, starts, index, match.index ?? 0, target, 'load', 'MISSING_LOAD_PATH');
  }
  for (const match of mask.matchAll(/\bResourceLoader\s*\.\s*load\s*\(/g)) {
    const parsed = /^ResourceLoader\s*\.\s*load\s*\(\s*"([^"]+)"/.exec(text.slice(match.index ?? 0));
    const target = parsed?.[1];
    if (!target) continue;
    checkRuntimePath(report, file, starts, index, match.index ?? 0, target, 'ResourceLoader.load', 'MISSING_LOAD_PATH');
  }
}

function checkMoveAndSlide(
  report: Report,
  file: string,
  text: string,
  mask: string,
  starts: readonly number[],
): void {
  for (const match of mask.matchAll(/\bmove_and_slide\s*\([^)]*\)/g)) {
    const call = match[0];
    const args = call.slice(call.indexOf('(') + 1, call.lastIndexOf(')')).trim();
    if (args !== '') {
      addIssue(
        report,
        file,
        starts,
        match.index ?? 0,
        'MOVE_AND_SLIDE_ARGUMENTS',
        'move_and_slide() takes no arguments in Godot 4.x',
        'Set the `velocity` property, then call `move_and_slide()`. It returns whether the body collided, not the velocity.',
      );
    }
    const lineStart = text.lastIndexOf('\n', match.index ?? 0) + 1;
    const lineEnd = text.indexOf('\n', match.index ?? 0);
    const line = text.slice(lineStart, lineEnd === -1 ? text.length : lineEnd).trim();
    if (/=\s*(?:self\.)?move_and_slide\s*\(/.test(line)) {
      addWarning(
        report,
        file,
        starts,
        match.index ?? 0,
        'MOVE_AND_SLIDE_RESULT',
        'move_and_slide() returns bool in Godot 4.x, not velocity',
        'Godot 4.x updates the `velocity` property in place; do not assign the result back to velocity.',
      );
    }
  }
}

function checkIndentation(
  report: Report,
  file: string,
  mask: string,
  starts: readonly number[],
): void {
  const lines = mask.split('\n');
  const tabs = lines.filter((line) => /^\t/.test(line)).length;
  const spaces = lines.filter((line) => /^ +[^\s]/.test(line)).length;
  if (tabs === 0 || spaces === 0) return;
  let depth = 0;
  lines.forEach((line, index) => {
    // Continuation lines inside brackets may be space-aligned by convention.
    if (depth === 0 && line.trim() !== '') {
      const mixed = /^ +\t|^\t+ /.exec(line);
      if (mixed) {
        addIssue(
          report,
          file,
          starts,
          (starts[index] ?? 0) + mixed.index,
          'MIXED_INDENTATION',
          'line mixes spaces and tabs for indentation',
          'GDScript rejects mixed indentation; use tabs consistently.',
        );
      } else if (/^ +[^\s]/.test(line)) {
        addIssue(
          report,
          file,
          starts,
          starts[index] ?? 0,
          'MIXED_INDENTATION',
          'line is indented with spaces in a tab-indented file',
          'The Godot 4.x parser stops with an inconsistent-indentation error; use tabs.',
        );
      }
    }
    for (const character of line) {
      if (character === '(' || character === '[' || character === '{') depth += 1;
      else if (character === ')' || character === ']' || character === '}') depth = Math.max(0, depth - 1);
    }
  });
}

function checkDeclarationPlacement(
  report: Report,
  file: string,
  mask: string,
  starts: readonly number[],
): void {
  const firstStatement = /^(?![ \t]*(?:#|@[\w.]+\b|class_name\b|extends\b|$))[ \t]*(\w+)/m.exec(mask);
  const extendsMatch = /^[ \t]*extends\b/m.exec(mask);
  if (firstStatement && extendsMatch && extendsMatch.index > firstStatement.index) {
    addIssue(
      report,
      file,
      starts,
      firstStatement.index,
      'EXTENDS_NOT_FIRST',
      'statement `' + (firstStatement[1] ?? '') + '` appears before `extends`',
      'Godot 4.x requires `@tool`, `@icon`, `class_name`, then `extends` before any other statement.',
    );
  }
  // Inner classes are separate scopes, so only top-level definitions collide.
  const seen = new Map<string, number>();
  for (const match of mask.matchAll(/^(?:static[ \t]+)?func[ \t]+([A-Za-z_]\w*)/gm)) {
    const name = match[1];
    if (!name) continue;
    if (seen.has(name)) {
      addIssue(
        report,
        file,
        starts,
        match.index ?? 0,
        'DUPLICATE_FUNCTION',
        'function ' + name + '() is defined twice',
        'Regenerate or rename one definition; the parser rejects duplicate function names.',
      );
    } else {
      seen.set(name, match.index ?? 0);
    }
  }
}

function checkAwait(report: Report, file: string, mask: string, starts: readonly number[]): void {
  for (const match of mask.matchAll(/\bawait\b/g)) {
    const rest = mask.slice((match.index ?? 0) + match[0].length).trimStart();
    if (rest === '' || /^[)\]}.,:]/.test(rest)) {
      addIssue(
        report,
        file,
        starts,
        match.index ?? 0,
        'AWAIT_WITHOUT_EXPRESSION',
        'await has no signal or coroutine after it',
        'Write `await signal_name` or `await some_coroutine()`.',
      );
    }
  }
}

function checkClassConflicts(
  report: Report,
  file: string,
  mask: string,
  starts: readonly number[],
  api: ApiIndex,
): void {
  for (const match of mask.matchAll(/^class_name[ \t]+([A-Za-z_]\w*)/gm)) {
    const name = match[1];
    if (!name || !api.hasClass(name)) continue;
    addIssue(
      report,
      file,
      starts,
      match.index ?? 0,
      'CLASS_HIDES_NATIVE',
      'class_name ' + name + ' hides a native class',
      'Godot 4.x rejects a script class that reuses a native class name; choose another name.',
    );
  }
}

function checkGdScript(
  report: Report,
  file: string,
  text: string,
  mask: string,
  starts: readonly number[],
  api: ApiIndex,
  context: CheckContext,
): void {
  const ancestry = context.index.ancestry(file);
  const declaredMethods = new Set<string>();
  for (const match of mask.matchAll(/^(?:static[ \t]+)?func[ \t]+([A-Za-z_]\w*)/gm)) {
    if (match[1]) declaredMethods.add(match[1]);
  }
  // Methods resolve through the whole script inheritance chain, so a callback
  // declared by a base script is not a missing target here.
  const customMethods = new Set<string>([...declaredMethods, ...ancestry.methods]);
  const declaredClasses = new Set<string>([
    ...context.projectClasses,
    ...ancestry.classNames,
  ]);
  for (const match of mask.matchAll(/^class[ \t]+([A-Za-z_]\w*)/gm)) {
    if (match[1]) declaredClasses.add(match[1]);
  }
  const declaredSignals = new Set<string>(ancestry.signals);
  for (const match of mask.matchAll(/^signal[ \t]+([A-Za-z_]\w*)/gm)) {
    if (match[1]) declaredSignals.add(match[1]);
  }
  // A local or member declaration shadows a removed class or global name.
  const declaredVariables = new Set<string>();
  for (const match of mask.matchAll(/\b(?:var|const)[ \t]+([A-Za-z_]\w*)/g)) {
    if (match[1]) declaredVariables.add(match[1]);
  }
  const functions = collectScriptFunctions(mask);

  // 3.x syntax that 4.x removed.
  for (const rule of removedSyntax) {
    // A function header without a return hint is a style warning, not a parse
    // error, so it stays a warning; the rest are hard errors.
    const target = rule.code === 'GODOT3_RETURN_HINT' ? addWarning : addIssue;
    for (const match of mask.matchAll(rule.pattern)) {
      target(report, file, starts, (match.index ?? 0) + (match[1] ?? '').length, rule.code, rule.message, rule.hint);
    }
  }
  for (const call of findDotBaseCalls(mask)) {
    addIssue(
      report,
      file,
      starts,
      call.index,
      'GODOT3_BASE_CALL',
      'Godot 3.x base call `.' + call.name + '()`',
      'Godot 4.x uses `super.' + call.name + '()`.',
    );
  }
  checkSuperCalls(report, file, mask, starts, functions, {
    api,
    ancestry,
    engineBases: ancestry.engineBases,
  });
  checkVirtualDispatch(report, file, mask, starts, functions, api, ancestry.engineBases, ancestry.ancestorMethods);
  checkAnnotations(report, file, mask, starts, api, functions);
  checkTypedCollections(report, file, mask, starts, api, declaredClasses);
  checkRemovedClasses(report, file, mask, starts, api, declaredClasses, declaredVariables);
  checkCalls(report, file, mask, starts, api, declaredClasses, customMethods, ancestry.engineBases);
  checkMemberCalls(report, file, mask, starts, customMethods);
  checkSignalTargets(report, file, text, mask, starts, api, ancestry.engineBases, customMethods, declaredSignals);
  checkScriptPaths(report, file, text, mask, starts, context.index);
  checkMoveAndSlide(report, file, text, mask, starts);
  checkAwait(report, file, mask, starts);
  checkClassConflicts(report, file, mask, starts, api);
  checkIndentation(report, file, mask, starts);
  checkDeclarationPlacement(report, file, mask, starts);
  for (const match of mask.matchAll(/^[ \t]*extends[ \t]+([A-Za-z_][\w.]*)/gm)) {
    const name = match[1];
    if (!name) continue;
    if (api.hasClass(name)) {
      report.verified.push(file + ': extends ' + name);
      continue;
    }
    if (declaredClasses.has(name)) continue;
    addWarning(
      report,
      file,
      starts,
      match.index ?? 0,
      'UNKNOWN_BASE_CLASS',
      'base class ' + name + ' is not in the 4.7 index',
      'It may be a project class or script path; confirm it exists.',
    );
  }
}

function checkProjectGodotText(
  report: Report,
  file: string,
  text: string,
  api: ApiIndex,
  index: ProjectIndex,
): void {
  checkGodotVersion(report, file, text);
  checkProjectSettings(report, file, text, api);
  checkAutoloadPaths(report, file, text, index);
}

async function* walk(directory: string): AsyncGenerator<string> {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (ignoredDirectories.has(entry.name) || entry.name.startsWith('.')) continue;
      yield* walk(path.join(directory, entry.name));
    } else if (entry.isFile()) {
      yield path.join(directory, entry.name);
    }
  }
}

async function loadIndex(file: string): Promise<ApiIndex> {
  let data: ApiIndexData;
  try {
    data = JSON.parse(await readFile(file, 'utf8')) as ApiIndexData;
  } catch (error) {
    throw new UsageError('cannot read API index ' + file + ': ' + errorMessage(error));
  }
  if (!data.classes || Object.keys(data.classes).length < 300) {
    throw new UsageError('API index looks incomplete: ' + file);
  }
  if (data.engineVersion !== '4.7.2') {
    throw new UsageError('API index must describe Godot 4.7.2, found ' + data.engineVersion);
  }
  return new ApiIndex(data);
}

function isGodotFileName(file: string): boolean {
  const base = path.basename(file).toLowerCase();
  const extension = path.extname(file).toLowerCase();
  return base === 'project.godot' || gdExtensions.has(extension) || sceneExtensions.has(extension);
}

// Every Godot file participates in the symbol index, including files that the
// caller does not want reported. `overlay` supplies proposed contents at paths
// relative to `root` and always wins over the on-disk file.
async function collectProjectFiles(
  root: string,
  overlay: string | null,
): Promise<Map<string, GodotFileEntry>> {
  if (overlay) {
    const relativeToRoot = path.relative(root, overlay);
    const relativeOverlay = path.relative(overlay, root);
    const nested = (value: string): boolean =>
      value === '' || (!value.startsWith('..') && !path.isAbsolute(value));
    if (nested(relativeToRoot) || nested(relativeOverlay)) {
      throw new UsageError('--overlay must be a separate directory, not inside --root or around it');
    }
  }
  const found = new Map<string, GodotFileEntry>();
  const record = (relative: string, absolute: string, isOverlay: boolean): void => {
    const entry: GodotFileEntry = found.get(relative) ?? { rootFile: null, overlayFile: null };
    if (isOverlay) entry.overlayFile = absolute;
    else entry.rootFile = absolute;
    found.set(relative, entry);
  };
  for await (const file of walk(root)) {
    if (!isGodotFileName(file)) continue;
    record(normalizeRelative(path.relative(root, file).split(path.sep).join('/')), file, false);
  }
  if (overlay) {
    for await (const file of walk(overlay)) {
      if (!isGodotFileName(file)) continue;
      record(normalizeRelative(path.relative(overlay, file).split(path.sep).join('/')), file, true);
    }
  }
  return found;
}

async function runCheck({ root, overlay, apiPath, files, strict }: RunCheckOptions): Promise<RunCheckResult> {
  const api = await loadIndex(apiPath);
  const report = createReport();
  const projectFiles = await collectProjectFiles(root, overlay);
  if (projectFiles.size === 0) throw new UsageError('no Godot 4.x files found under ' + root);
  const index = new ProjectIndex(root, api);
  const texts = new Map<string, string>();
  for (const [relative, entry] of projectFiles) {
    const source = entry.overlayFile ?? entry.rootFile;
    if (!source) continue;
    texts.set(relative, (await readFile(source, 'utf8')).replace(/\r\n/g, '\n'));
  }
  for (const [relative, text] of texts) {
    if (path.posix.basename(relative) === 'project.godot') {
      index.addProjectGodot(text);
      continue;
    }
    const extension = path.posix.extname(relative).toLowerCase();
    if (gdExtensions.has(extension)) index.addScript(relative, text);
    else if (sceneExtensions.has(extension)) index.addScene(relative);
  }
  let targets: string[];
  if (files.length) {
    targets = [];
    for (const entry of files) {
      const relative = normalizeRelative(entry);
      if (!projectFiles.has(relative)) {
        throw new UsageError('--files entry is not a Godot file under --root: ' + relative);
      }
      if (!targets.includes(relative)) targets.push(relative);
    }
  } else {
    targets = [...projectFiles.keys()]
      .filter((relative) => !unreportedDirectories.has(relative.split('/')[0] ?? relative))
      .sort();
  }
  if (targets.length === 0) throw new UsageError('no Godot 4.x files found under ' + root);
  const context: CheckContext = {
    projectClasses: new Set<string>([...index.classNames, ...index.autoloads]),
    index,
  };
  for (const file of targets) {
    const text = texts.get(file);
    if (text == null) continue;
    const extension = path.posix.extname(file).toLowerCase();
    if (path.posix.basename(file) === 'project.godot') {
      checkProjectGodotText(report, file, text, api, context.index);
    } else if (gdExtensions.has(extension)) {
      const starts = lineStarts(text);
      const mask = maskCommentsAndStrings(text);
      checkGdScript(report, file, text, mask, starts, api, context);
    } else if (sceneExtensions.has(extension)) {
      checkScene(report, file, text, api, context.projectClasses, context.index);
    }
    report.checked.push(file);
  }
  if (strict) {
    for (const warning of report.warnings.splice(0)) {
      report.errors.push({ ...warning, code: 'STRICT_' + warning.code });
    }
  }
  return { report, targets };
}

function formatReport(report: Report, targets: readonly string[]): string {
  const lines: string[] = [];
  const describe = (issue: Issue, level: string): string =>
    issue.file +
    ':' +
    issue.line +
    ':' +
    issue.column +
    ' ' +
    level +
    ' ' +
    issue.code +
    ' ' +
    issue.message +
    (issue.hint ? ' | ' + issue.hint : '');
  for (const issue of report.errors) lines.push(describe(issue, 'error'));
  for (const issue of report.warnings) lines.push(describe(issue, 'warning'));
  lines.push('');
  lines.push(
    'checked ' +
      targets.length +
      ' file(s); errors ' +
      report.errors.length +
      '; warnings ' +
      report.warnings.length +
      '; verified symbols ' +
      report.verified.length,
  );
  lines.push(
    report.errors.length === 0
      ? 'Static checks passed. Runtime semantics, call signatures, and non-script resources still require the Godot 4.7.2 parser or a headless run.'
      : 'Static checks failed. Fix every error before running the Godot 4.7.2 parser.',
  );
  return lines.join('\n');
}

const fixtures: readonly Fixture[] = [
  {
    name: 'clean-4x',
    files: {
      'project.godot':
        'config_version=5\n\n[application]\n\nconfig/name="Demo"\nrun/main_scene="res://Main.tscn"\n\n[display]\n\nwindow/size/viewport_width=1280\n',
      'player.gd':
        'extends CharacterBody2D\n\nconst SPEED := 120.0\nvar velocity: Vector2 = Vector2.ZERO\n@onready var sprite: Sprite2D = $Sprite\n\nfunc _physics_process(_delta: float) -> void:\n\tvelocity = Input.get_vector("left", "right", "up", "down") * SPEED\n\tmove_and_slide()\n\nfunc _ready() -> void:\n\tdied.connect(_on_died)\n\nsignal died\n\nfunc _on_died() -> void:\n\tqueue_free()\n',
      'Main.tscn':
        '[gd_scene load_steps=2 format=3]\n\n[ext_resource type="Script" path="res://player.gd" id="1"]\n\n[node name="Main" type="Node2D"]\n\n[node name="Player" type="CharacterBody2D" parent="."]\nscript = ExtResource("1")\n',
    },
    expect: 'pass',
  },
  {
    name: 'godot3-project',
    files: { 'project.godot': 'config_version=4\n\n[application]\n\nconfig/name="Demo"\n' },
    expect: 'fail',
    expectCodes: ['GODOT3_PROJECT'],
  },
  {
    name: 'godot3-script',
    files: {
      'player.gd':
        'tool\nextends KinematicBody2D\n\nonready var sprite = $Sprite\nexport(int) var hp = 1\n\nfunc _physics_process(delta):\n\tyield(get_tree().create_timer(1.0), "timeout")\n\tvar scene = preload("res://E.tscn").instance()\n\tvar packed = PoolStringArray()\n\tvar x = rand_range(0.0, 1.0)\n\tget_tree().change_scene("res://Main.tscn")\n',
      'Main.tscn': '[gd_scene format=2]\n\n[node name="Main" type="Node2D"]\n',
    },
    expect: 'fail',
    expectCodes: ['GODOT3_TOOL', 'GODOT3_ONREADY', 'GODOT3_EXPORT', 'GODOT3_YIELD', 'WRONG_SCENE_FORMAT'],
  },
  {
    name: 'super-virtual-without-base',
    files: {
      'base.gd': 'extends Node\n\nfunc plain() -> void:\n\tpass\n',
      'child.gd': 'extends "res://base.gd"\n\nfunc _ready() -> void:\n\tsuper._ready()\n',
    },
    expect: 'fail',
    expectCodes: ['SUPER_VIRTUAL'],
  },
  {
    name: 'super-virtual-with-base-ok',
    files: {
      'base.gd': 'extends Node\n\nfunc _ready() -> void:\n\tpass\n',
      'child.gd': 'extends "res://base.gd"\n\nfunc _ready() -> void:\n\tsuper._ready()\n',
    },
    expect: 'pass',
  },
  {
    name: 'super-ordinary-method',
    files: {
      'base.gd': 'extends Node\n\nfunc plain() -> void:\n\tpass\n',
      'child.gd': 'extends "res://base.gd"\n\nfunc plain() -> void:\n\tsuper.plain()\n',
    },
    expect: 'pass',
  },
  {
    name: 'super-missing-method',
    files: {
      'base.gd': 'extends Node\n',
      'child.gd': 'extends "res://base.gd"\n\nfunc plain() -> void:\n\tsuper.plain()\n',
    },
    expect: 'fail',
    expectCodes: ['SUPER_UNKNOWN'],
  },
  {
    name: 'super-in-static',
    files: {
      'base.gd': 'extends Node\n\nstatic func helper() -> void:\n\tpass\n',
      'child.gd': 'extends "res://base.gd"\n\nstatic func helper() -> void:\n\tsuper.helper()\n',
    },
    expect: 'fail',
    expectCodes: ['SUPER_IN_STATIC'],
  },
  {
    name: 'init-super-missing-warns',
    files: {
      'base.gd': 'extends Node\n\nfunc _init() -> void:\n\tpass\n',
      'child.gd': 'extends "res://base.gd"\n\nfunc _init() -> void:\n\tpass\n',
    },
    expect: 'pass',
  },
  {
    name: 'init-super-warning',
    files: {
      'base.gd': 'extends Node\n\nfunc _init() -> void:\n\tpass\n',
      'child.gd': 'extends "res://base.gd"\n\nfunc _init() -> void:\n\tpass\n',
    },
    strict: true,
    expect: 'fail',
    expectCodes: ['STRICT_MISSING_SUPER_INIT'],
  } as Fixture,
  {
    name: 'tool-after-extends',
    files: { 'x.gd': 'extends Node\n\n@tool\nfunc _ready() -> void:\n\tpass\n' },
    expect: 'fail',
    expectCodes: ['TOOL_AFTER_EXTENDS'],
  },
  {
    name: 'tool-first-ok',
    files: { 'x.gd': '@tool\nextends Node\n\nfunc _ready() -> void:\n\tpass\n' },
    expect: 'pass',
  },
  {
    name: 'export-in-function',
    files: { 'x.gd': 'extends Node\n\nfunc _ready() -> void:\n\t@export var z := 1\n' },
    expect: 'fail',
    expectCodes: ['ANNOTATION_IN_FUNCTION'],
  },
  {
    name: 'export-without-type',
    files: { 'x.gd': 'extends Node\n\n@export var z\n' },
    expect: 'fail',
    expectCodes: ['EXPORT_WITHOUT_TYPE'],
  },
  {
    name: 'typed-collections-ok',
    files: {
      'x.gd':
        'extends Node\n\nvar items: Array[int] = []\nvar by_name: Dictionary[String, int] = {}\nvar cb: Callable = Callable(self, "_on_ping")\n\nfunc _on_ping() -> void:\n\tpass\n',
    },
    expect: 'pass',
  },
  {
    name: 'typed-array-arity',
    files: { 'x.gd': 'extends Node\n\nvar bad: Array[int, String] = []\n' },
    expect: 'fail',
    expectCodes: ['TYPED_ARRAY_ARITY'],
  },
  {
    name: 'string-connect',
    files: {
      'x.gd': 'extends Node\n\nsignal timed_out\n\nfunc _ready() -> void:\n\tconnect("timed_out", self, "_on_timeout")\n\nfunc _on_timeout() -> void:\n\tpass\n',
    },
    expect: 'fail',
    expectCodes: ['GODOT3_CONNECT'],
  },
  {
    name: 'callable-connect-missing-target',
    files: {
      'x.gd': 'extends Node\n\nsignal timed_out\n\nfunc _ready() -> void:\n\ttimed_out.connect(_on_missing)\n',
    },
    expect: 'fail',
    expectCodes: ['UNKNOWN_SIGNAL_TARGET'],
  },
  {
    name: 'emit-undeclared',
    files: { 'x.gd': 'extends Node\n\nfunc fire() -> void:\n\tmissing_signal.emit()\n' },
    expect: 'fail',
    expectCodes: ['UNDECLARED_SIGNAL'],
  },
  {
    name: 'emit-declared-ok',
    files: { 'x.gd': 'extends Node\n\nsignal done\n\nfunc fire() -> void:\n\tdone.emit()\n' },
    expect: 'pass',
  },
  {
    name: 'class-hides-native',
    files: { 'x.gd': 'extends Node\n\nclass_name Node2D\n' },
    expect: 'fail',
    expectCodes: ['CLASS_HIDES_NATIVE'],
  },
  {
    name: 'missing-extends-path',
    files: { 'x.gd': 'extends "res://Missing.gd"\n\nfunc run() -> void:\n\tpass\n' },
    expect: 'fail',
    expectCodes: ['MISSING_EXTENDS_PATH'],
  },
  {
    name: 'missing-preload-path',
    files: { 'x.gd': 'extends Node\n\nconst Missing = preload("res://Missing.gd")\n' },
    expect: 'fail',
    expectCodes: ['MISSING_PRELOAD_PATH'],
  },
  {
    name: 'missing-load-path',
    files: { 'x.gd': 'extends Node\n\nfunc _ready() -> void:\n\tvar scene = load("res://Gone.tscn")\n\tprint(scene)\n' },
    expect: 'fail',
    expectCodes: ['MISSING_LOAD_PATH'],
  },
  {
    name: 'existing-scene-load-ok',
    files: {
      'Level.tscn': '[gd_scene format=3]\n\n[node name="Level" type="Node2D"]\n',
      'x.gd':
        'extends Node\n\nconst Level = preload("res://Level.tscn")\n\nfunc _ready() -> void:\n\tvar other = load("res://Level.tscn")\n\tprint(Level)\n\tprint(other)\n',
    },
    expect: 'pass',
  },
  {
    name: 'commented-paths-ok',
    files: {
      'x.gd':
        'extends Node\n\n# extends "res://Gone.gd" and preload("res://Gone.gd")\nvar note := \'preload("res://Gone.gd")\'\n\nfunc _ready() -> void:\n\tprint(note)\n',
    },
    expect: 'pass',
  },
  {
    name: 'member-load-ok',
    files: { 'x.gd': 'extends Node\n\nvar loader = null\n\nfunc _ready() -> void:\n\tloader.load("res://Gone.gd")\n' },
    expect: 'pass',
  },
  {
    name: 'comment-shift-keeps-connect-check',
    files: {
      'x.gd': '# leading comment\nextends Node\n\nsignal done\n\nfunc _ready() -> void:\n\tdone.connect(missing_handler)\n',
    },
    expect: 'fail',
    expectCodes: ['UNKNOWN_SIGNAL_TARGET'],
  },
  {
    name: 'dot-base-call',
    files: {
      'base.gd': 'extends Node\n\nfunc _ready() -> void:\n\tpass\n',
      'child.gd': 'extends "res://base.gd"\n\nfunc _ready() -> void:\n\t._ready()\n',
    },
    expect: 'fail',
    expectCodes: ['GODOT3_BASE_CALL'],
  },
  {
    name: 'removed-class',
    files: { 'x.gd': 'extends Spatial\n\nfunc _ready() -> void:\n\tpass\n' },
    expect: 'fail',
    expectCodes: ['GODOT3_CLASS'],
  },
  {
    name: 'removed-global',
    files: { 'x.gd': 'extends Node\n\nfunc _ready() -> void:\n\tvar r = rand_range(0.0, 1.0)\n\tprint(r)\n' },
    expect: 'fail',
    expectCodes: ['GODOT3_GLOBAL'],
  },
  {
    name: 'removed-method',
    files: { 'x.gd': 'extends Node\n\nfunc _ready() -> void:\n\tupdate()\n' },
    expect: 'fail',
    expectCodes: ['GODOT3_METHOD'],
  },
  {
    // `change_scene()` and `instance()` parse in 4.7.2, so they warn.
    name: 'deprecated-runtime-method',
    files: {
      'x.gd':
        'extends Node\n\nfunc _ready() -> void:\n\tget_tree().change_scene("res://Main.tscn")\n\tvar n = load("res://Main.tscn").instance()\n\tprint(n)\n',
      'Main.tscn': '[gd_scene format=3]\n\n[node name="Main" type="Node2D"]\n',
    },
    strict: true,
    expect: 'fail',
    expectCodes: ['STRICT_GODOT3_RUNTIME_METHOD'],
  },
  {
    name: 'move-and-slide-arguments',
    files: { 'x.gd': 'extends CharacterBody2D\n\nfunc _physics_process(_delta: float) -> void:\n\tmove_and_slide(velocity)\n' },
    expect: 'fail',
    expectCodes: ['MOVE_AND_SLIDE_ARGUMENTS'],
  },
  {
    name: 'mixed-indentation',
    files: { 'x.gd': 'extends Node\n\nfunc _ready() -> void:\n\tvar x = 1\n    var y = 2\n' },
    expect: 'fail',
    expectCodes: ['MIXED_INDENTATION'],
  },
  {
    name: 'duplicate-function',
    files: { 'x.gd': 'extends Node\n\nfunc a() -> void:\n\tpass\n\nfunc a() -> void:\n\tpass\n' },
    expect: 'fail',
    expectCodes: ['DUPLICATE_FUNCTION'],
  },
  {
    name: 'inner-class-duplicate-ok',
    files: {
      'x.gd':
        'extends Node\n\nclass Left:\n\tfunc run() -> void:\n\t\tpass\n\nclass Right:\n\tfunc run() -> void:\n\t\tpass\n\nfunc run() -> void:\n\tpass\n',
    },
    expect: 'pass',
  },
  {
    name: 'overlay-base-script',
    files: { 'child.gd': 'extends "res://base.gd"\n\nfunc _ready() -> void:\n\tsuper._ready()\n' },
    overlay: { 'base.gd': 'extends Node\n\nfunc _ready() -> void:\n\tpass\n' },
    expect: 'pass',
  },
  {
    name: 'files-filter-reports-targets-only',
    files: {
      'Clean.gd': 'extends Node\n\nfunc _ready() -> void:\n\tprint("ok")\n',
      'Bad.gd': 'extends Spatial\n\nfunc _ready() -> void:\n\tpass\n',
    },
    files_filter: ['Clean.gd'],
    expect: 'pass',
    absentFromReport: ['Bad.gd'],
  },
  {
    name: 'triple-quoted-ok',
    files: {
      'x.gd':
        'extends Node\n\nvar shader = """\nshader_type canvas_item;\nvoid fragment() {\n\tyield something;\n}\n"""\n\nvar note := \'\'\'\nSpatial and KinematicBody2D and instance() are 3.x\n\'\'\'\n\nfunc _ready() -> void:\n\tprint(shader + note)\n',
    },
    expect: 'pass',
  },
  {
    name: 'project-setting-3x',
    files: {
      'project.godot': 'config_version=5\n\n[display]\n\nwindow/size/width=1280\n',
    },
    expect: 'fail',
    expectCodes: ['GODOT3_PROJECT_SETTING'],
  },
  {
    name: 'clean-4x-project-settings',
    files: {
      'project.godot': [
        'config_version=5',
        '',
        '[application]',
        '',
        'config/name="Demo"',
        'run/main_scene="res://Main.tscn"',
        '',
        '[autoload]',
        '',
        'Game="*res://game.gd"',
        '',
        '[display]',
        '',
        'window/size/viewport_width=1280',
        'window/stretch/mode="canvas_items"',
        '',
        '[input]',
        '',
        'jump={',
        '"deadzone": 0.5,',
        '"events": []',
        '}',
        '',
        '[layer_names]',
        '',
        '2d_physics/layer_1="world"',
        '',
        '[physics]',
        '',
        'common/physics_ticks_per_second=60',
        '',
      ].join('\n'),
      'game.gd': 'extends Node\n',
    },
    expect: 'pass',
  },
  {
    name: 'missing-autoload-path',
    files: { 'project.godot': 'config_version=5\n\n[autoload]\n\nGame="*res://Gone.gd"\n' },
    expect: 'fail',
    expectCodes: ['MISSING_AUTOLOAD_PATH'],
  },
  {
    name: 'missing-scene-script',
    files: {
      'Main.tscn':
        '[gd_scene load_steps=2 format=3]\n\n[ext_resource type="Script" path="res://Gone.gd" id="1"]\n\n[node name="Main" type="Node2D"]\n',
    },
    expect: 'fail',
    expectCodes: ['MISSING_SCENE_SCRIPT_PATH'],
  },
  {
    name: 'scene-custom-class-ok',
    files: {
      'turret.gd': 'extends Node2D\n\nclass_name Turret2D\n',
      'Level.tscn':
        '[gd_scene load_steps=2 format=3]\n\n[ext_resource type="Script" path="res://turret.gd" id="1"]\n\n[node name="Turret" type="Turret2D"]\nscript = ExtResource("1")\n',
    },
    expect: 'pass',
  },
];

async function selfTest(): Promise<void> {
  const { mkdtemp, rm, writeFile, mkdir } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const staging = await mkdtemp(path.join(tmpdir(), 'azskills-godot4-selftest-'));
  const failures: string[] = [];
  try {
    for (const fixture of fixtures) {
      const root = path.join(staging, fixture.name);
      for (const [name, body] of Object.entries(fixture.files)) {
        const target = path.join(root, name);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, body, 'utf8');
      }
      const overlay = fixture.overlay ? path.join(staging, fixture.name + '-overlay') : null;
      if (overlay) {
        for (const [name, body] of Object.entries(fixture.overlay ?? {})) {
          const target = path.join(overlay, name);
          await mkdir(path.dirname(target), { recursive: true });
          await writeFile(target, body, 'utf8');
        }
      }
      const strict = (fixture as Fixture & { strict?: boolean }).strict === true;
      const { report } = await runCheck({
        root,
        overlay,
        apiPath: defaultApi,
        files: fixture.files_filter ?? [],
        strict,
      });
      const passed = report.errors.length === 0;
      const expected = fixture.expect === 'pass';
      if (passed === expected) {
        for (const code of fixture.expectCodes ?? []) {
          if (!report.errors.some((error) => error.code === code)) {
            failures.push(fixture.name + ': expected error code ' + code + ' but got [' + report.errors.map((error) => error.code).join(', ') + ']');
          }
        }
        for (const file of fixture.absentFromReport ?? []) {
          if ([...report.errors, ...report.warnings].some((issue) => issue.file === file)) {
            failures.push(fixture.name + ': reported ' + file + ' even though --files excluded it');
          }
        }
        continue;
      }
      failures.push(
        fixture.name +
          ': expected ' +
          fixture.expect +
          ' but got ' +
          (passed ? 'pass' : 'fail') +
          ' [' +
          report.errors.map((error) => error.code).join(', ') +
          ']',
      );
      for (const error of report.errors) failures.push('  detail ' + fixture.name + ': ' + error.code + ' ' + error.message);
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  if (failures.length) {
    console.error('Self-test failed:\n' + failures.join('\n'));
    process.exit(1);
  }
  console.log('Self-test passed: ' + fixtures.length + ' fixtures (clean 4.x vs 3.x/regression cases).');
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log(
      'Usage: node check-godot-4x.ts --root <project> [--api <api-4.7.2.json>] [--overlay <dir>] [--files a.gd,b.tscn] [--json] [--strict] [--self-test]',
    );
    return;
  }
  if (args.includes('--self-test')) {
    await selfTest();
    return;
  }
  const root = path.resolve(valueOf(args, '--root') ?? process.cwd());
  const info = await stat(root).catch(() => null);
  if (!info || !info.isDirectory()) throw new UsageError('--root is not a directory: ' + root);
  const apiPath = path.resolve(valueOf(args, '--api') ?? defaultApi);
  const overlayValue = valueOf(args, '--overlay');
  const overlay = overlayValue ? path.resolve(overlayValue) : null;
  if (overlay) {
    const overlayInfo = await stat(overlay).catch(() => null);
    if (!overlayInfo || !overlayInfo.isDirectory()) throw new UsageError('--overlay is not a directory: ' + overlay);
  }
  const fileList = valueOf(args, '--files');
  const files = fileList
    ? fileList
        .split(/[,;]/)
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
  const { report, targets } = await runCheck({
    root,
    overlay,
    apiPath,
    files,
    strict: args.includes('--strict'),
  });
  if (args.includes('--json')) {
    process.stdout.write(
      JSON.stringify(
        {
          ok: report.errors.length === 0,
          checked: targets,
          errors: report.errors,
          warnings: report.warnings,
          verified: report.verified,
          limitations:
            'Static API and syntax checks with project-wide script context. Runtime semantics, call signatures, dynamic access, and non-script resource validity require the Godot 4.7.2 parser or a headless run.',
        },
        null,
        2,
      ) + '\n',
    );
  } else {
    process.stdout.write(formatReport(report, targets) + '\n');
  }
  process.exitCode = report.errors.length === 0 ? 0 : 1;
}

main().catch((error: unknown) => {
  if (error instanceof UsageError) {
    console.error(error.message);
    process.exitCode = 2;
    return;
  }
  const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
  console.error(message);
  process.exitCode = 2;
});
