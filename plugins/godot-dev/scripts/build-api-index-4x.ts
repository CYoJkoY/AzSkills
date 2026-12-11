#!/usr/bin/env node
/*
 * Regenerate references/godot-4x/api-4.7.2.json from the official Godot 4.7.2
 * class reference. Dependency-free.
 *
 * The class data comes from doc/classes plus module and platform
 * doc_classes XML. GDScript keywords, annotations, and utility functions are
 * read from the engine source when --gdscript-source is given; otherwise the
 * 4.7.2 lists verified against the official source are used and recorded as
 * curated in the snapshot.
 *
 * Source:
 *   https://github.com/godotengine/godot/tree/4.7.2-stable/doc/classes
 *   https://github.com/godotengine/godot/blob/4.7.2-stable/modules/gdscript/gdscript_tokenizer.cpp
 *   https://github.com/godotengine/godot/blob/4.7.2-stable/modules/gdscript/gdscript_parser.cpp
 *   https://github.com/godotengine/godot/blob/4.7.2-stable/modules/gdscript/gdscript_utility_functions.cpp
 *
 * Usage:
 *   node plugins/godot-dev/scripts/build-api-index-4x.ts --source <checkout-or-doc-tree> [--gdscript-source <modules/gdscript>] [--out <file>]
 *   node plugins/godot-dev/scripts/build-api-index-4x.ts --ref 4.7.2-stable [--out <file>]
 */

import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const defaultOut = path.join(root, 'references', 'godot-4x', 'api-4.7.2.json');
const ref = valueOf('--ref') ?? '4.7.2-stable';
const out = path.resolve(valueOf('--out') ?? defaultOut);
const commit = valueOf('--commit');
const sourceDir = valueOf('--source');
const gdscriptSource = valueOf('--gdscript-source');

interface ClassEntry {
  inherits: string | null;
  methods: string[];
  properties: string[];
  signals: string[];
  constants: string[];
  vararg?: string[];
  virtual?: string[];
}

interface LanguageIndex {
  keywords: string[];
  annotations: string[];
  builtinFunctions: string[];
  builtinTypes: string[];
  languageSource: string;
}

function valueOf(flag: string): string | null {
  const index = process.argv.indexOf(flag);
  if (index < 0) return null;
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) throw new Error(flag + ' requires a value');
  return value;
}

function decode(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, '&');
}

function attributes(tag: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const match of tag.matchAll(/([A-Za-z_][\w:-]*)\s*=\s*"([^"]*)"/g)) {
    const key = match[1];
    const value = match[2];
    if (key !== undefined && value !== undefined) result[key] = decode(value);
  }
  return result;
}

function uniqueSorted(values: Iterable<string>): string[] {
  return [...new Set(values)].sort();
}

function parseClass(xml: string, file: string): [string, ClassEntry] {
  const classTag = /<class\b([^>]*)>/.exec(xml);
  if (!classTag) throw new Error(file + ': missing <class> element');
  const head = attributes(classTag[1] ?? '');
  if (!head.name) throw new Error(file + ': class has no name');
  const methods: string[] = [];
  const virtuals: string[] = [];
  const vararg: string[] = [];
  for (const match of xml.matchAll(/<method\b([^>]*)>/g)) {
    const meta = attributes(match[1] ?? '');
    if (!meta.name) continue;
    methods.push(meta.name);
    const qualifiers = meta.qualifiers ?? '';
    if (qualifiers.includes('virtual')) virtuals.push(meta.name);
    if (qualifiers.includes('vararg')) vararg.push(meta.name);
  }
  const properties: string[] = [];
  for (const match of xml.matchAll(/<member\b([^>]*)>/g)) {
    const meta = attributes(match[1] ?? '');
    if (meta.name) properties.push(meta.name);
  }
  const signals: string[] = [];
  for (const match of xml.matchAll(/<signal\b([^>]*)>/g)) {
    const meta = attributes(match[1] ?? '');
    if (meta.name) signals.push(meta.name);
  }
  const constants: string[] = [];
  for (const match of xml.matchAll(/<constant\b([^>]*)>/g)) {
    const meta = attributes(match[1] ?? '');
    if (meta.name) constants.push(meta.name);
  }
  const entry: ClassEntry = {
    inherits: head.inherits ?? null,
    methods: uniqueSorted(methods),
    properties: uniqueSorted(properties),
    signals: uniqueSorted(signals),
    constants: uniqueSorted(constants),
  };
  if (vararg.length) entry.vararg = uniqueSorted(vararg);
  if (virtuals.length) entry.virtual = uniqueSorted(virtuals);
  return [head.name, entry];
}

async function xmlFiles(directory: string): Promise<string[]> {
  const found: string[] = [];
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) found.push(...(await xmlFiles(full)));
    else if (entry.isFile() && entry.name.endsWith('.xml')) found.push(full);
  }
  return found;
}

async function collectFromTree(tree: string): Promise<string[]> {
  const files = await xmlFiles(tree);
  if (files.length < 300) throw new Error('Suspiciously few class files under ' + tree + ': ' + files.length);
  return files;
}

function tarEntries(buffer: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  let offset = 0;
  while (offset + 512 <= buffer.length) {
    const header = buffer.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const name = prefix ? prefix + '/' + rawName : rawName;
    const size = parseInt(header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim() || '0', 8);
    const type = header[156];
    const dataStart = offset + 512;
    if (type === 0x30 || type === 0) entries.set(name, buffer.subarray(dataStart, dataStart + size));
    offset = dataStart + Math.ceil(size / 512) * 512;
  }
  return entries;
}

async function downloadSource(): Promise<Map<string, Buffer>> {
  const url = 'https://codeload.github.com/godotengine/godot/tar.gz/refs/tags/' + ref;
  const response = await fetch(url, { headers: { 'user-agent': 'AzSkills-godot-api-index' } });
  if (!response.ok) throw new Error('HTTP ' + response.status + ' downloading ' + url);
  return tarEntries(gunzipSync(Buffer.from(await response.arrayBuffer())));
}

// ---- GDScript language surface -------------------------------------------

// Verified against the 4.7.2 sources. Only used when --gdscript-source is not
// supplied; the snapshot records which branch produced its data.
const CURATED_KEYWORDS = [
  'and', 'as', 'assert', 'await', 'break', 'breakpoint', 'class', 'class_name',
  'const', 'continue', 'elif', 'else', 'enum', 'extends', 'for', 'func', 'if',
  'in', 'INF', 'is', 'match', 'namespace', 'NAN', 'not', 'or', 'pass', 'PI',
  'preload', 'return', 'self', 'signal', 'static', 'super', 'TAU', 'trait',
  'var', 'void', 'when', 'while', 'yield',
];

const CURATED_ANNOTATIONS = [
  '@abstract', '@export', '@export_category', '@export_color_no_alpha',
  '@export_custom', '@export_dir', '@export_enum', '@export_exp_easing',
  '@export_file', '@export_file_path', '@export_flags', '@export_flags_2d_navigation',
  '@export_flags_2d_physics', '@export_flags_2d_render', '@export_flags_3d_navigation',
  '@export_flags_3d_physics', '@export_flags_3d_render', '@export_flags_avoidance',
  '@export_global_dir', '@export_global_file', '@export_group', '@export_multiline',
  '@export_node_path', '@export_placeholder', '@export_range', '@export_storage',
  '@export_subgroup', '@export_tool_button', '@icon', '@onready', '@rpc',
  '@static_unload', '@tool', '@warning_ignore', '@warning_ignore_restore',
  '@warning_ignore_start',
];

const CURATED_UTILITY_FUNCTIONS = [
  '_char', 'Color8', 'convert', 'dict_to_inst', 'get_stack', 'inst_to_dict',
  'is_instance_of', 'len', 'load', 'ord', 'print_debug', 'print_stack', 'range',
  'type_exists',
];

async function languageIndex(globalTypes: string[]): Promise<LanguageIndex> {
  const languageSource = gdscriptSource
    ? 'parsed from the 4.7.2 modules/gdscript sources'
    : 'curated from the official 4.7.2 modules/gdscript sources';
  let keywords = CURATED_KEYWORDS;
  let annotations = CURATED_ANNOTATIONS;
  let builtinFunctions = CURATED_UTILITY_FUNCTIONS;
  if (gdscriptSource) {
    const tokenizer = await readFile(path.join(gdscriptSource, 'gdscript_tokenizer.cpp'), 'utf8');
    const parser = await readFile(path.join(gdscriptSource, 'gdscript_parser.cpp'), 'utf8');
    const utilities = await readFile(path.join(gdscriptSource, 'gdscript_utility_functions.cpp'), 'utf8');
    keywords = parseKeywords(tokenizer);
    annotations = parseAnnotations(parser);
    builtinFunctions = parseUtilityFunctions(utilities);
  }
  return {
    keywords: uniqueSorted(keywords),
    annotations: uniqueSorted(annotations),
    builtinFunctions: uniqueSorted(builtinFunctions),
    builtinTypes: uniqueSorted(globalTypes),
    languageSource,
  };
}

function parseKeywords(source: string): string[] {
  const start = source.indexOf('#define KEYWORDS(KEYWORD_GROUP, KEYWORD)');
  const end = start < 0 ? -1 : source.indexOf('#undef KEYWORDS', start);
  if (start < 0 || end < 0) throw new Error('cannot locate the GDScript keyword table');
  const names = [...source.slice(start, end).matchAll(/KEYWORD\("([^"]+)"/g)].map((match) => match[1]);
  if (names.length < 20) throw new Error('Suspiciously few GDScript keywords: ' + names.length);
  return names.filter((name): name is string => name !== undefined);
}

function parseAnnotations(source: string): string[] {
  const names = [...source.matchAll(/register_annotation\(MethodInfo\("(@[A-Za-z_0-9]+)"/g)].map((match) => match[1]);
  if (names.length < 20) throw new Error('Suspiciously few GDScript annotations: ' + names.length);
  return names.filter((name): name is string => name !== undefined);
}

function parseUtilityFunctions(source: string): string[] {
  const start = source.indexOf('void GDScriptUtilityFunctions::register_functions()');
  const end = start < 0 ? -1 : source.indexOf('void GDScriptUtilityFunctions::unregister_functions()', start);
  if (start < 0 || end < 0) throw new Error('cannot locate the GDScript utility function table');
  const names = [...source.slice(start, end).matchAll(/REGISTER_FUNC\(\s*([A-Za-z_0-9]+)/g)].map((match) => match[1]);
  if (names.length < 10) throw new Error('Suspiciously few GDScript utility functions: ' + names.length);
  return names.filter((name): name is string => name !== undefined);
}

// TYPE_* constants of the Variant.Type enum are the built-in type names.
function builtinTypesFromGlobalScope(xml: string): string[] {
  const names: string[] = [];
  for (const match of xml.matchAll(/<constant\b([^>]*)>/g)) {
    const meta = attributes(match[1] ?? '');
    if (meta.enum !== 'Variant.Type' || !meta.name) continue;
    if (meta.name === 'TYPE_NIL' || meta.name === 'TYPE_OBJECT') continue;
    if (meta.name === 'TYPE_MAX') continue;
    names.push(meta.name.replace(/^TYPE_/, ''));
  }
  return names;
}

async function main(): Promise<void> {
  let files: string[];
  let tree: Map<string, Buffer> | null = null;
  if (sourceDir) {
    files = await collectFromTree(sourceDir);
  } else {
    tree = await downloadSource();
    files = [];
  }
  const classes: Record<string, ClassEntry> = {};
  let globalScopeXml = '';
  const collect = (file: string, xml: string): void => {
    const [name, entry] = parseClass(xml, file);
    if (name === '@GlobalScope') globalScopeXml = xml;
    classes[name] = entry;
  };
  if (tree) {
    for (const [name, data] of tree) {
      const match = /^[^/]+\/(?:doc\/classes|modules\/[^/]+\/doc_classes|platform\/[^/]+\/doc_classes)\/([^/]+)\.xml$/.exec(name);
      if (match) collect(name, data.toString('utf8'));
    }
  } else {
    for (const file of files) collect(file, await readFile(file, 'utf8'));
  }
  if (Object.keys(classes).length < 300) throw new Error('Suspiciously few classes parsed');
  if (!globalScopeXml) throw new Error('missing @GlobalScope.xml; cannot derive built-in types');
  const language = await languageIndex(builtinTypesFromGlobalScope(globalScopeXml));
  const index = {
    schemaVersion: 1,
    engine: 'godot',
    engineVersion: '4.7.2',
    ref,
    commit: commit ?? 'ed1daf0bf001b61586d9930840f2f1394092c079',
    source: 'https://github.com/godotengine/godot/tree/' + ref + '/doc/classes',
    license: 'MIT (Godot Engine documentation is distributed with the engine source)',
    generatedAt: new Date().toISOString(),
    classCount: Object.keys(classes).length,
    ...language,
    builtinSource:
      'https://github.com/godotengine/godot/blob/' + ref + '/modules/gdscript/gdscript_utility_functions.cpp',
    classes,
  };
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify(index) + '\n', 'utf8');
  const bytes = (await readFile(out)).byteLength;
  console.log(
    'Wrote ' +
      out +
      ' (' +
      index.classCount +
      ' classes, ' +
      language.builtinTypes.length +
      ' built-in types, ' +
      language.keywords.length +
      ' keywords, ' +
      language.annotations.length +
      ' annotations, ' +
      bytes +
      ' bytes) for Godot 4.7.2 at ' +
      ref,
  );
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
