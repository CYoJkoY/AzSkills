#!/usr/bin/env node
/*
 * Regenerate references/godot-4x/api-4.8.json from the official Godot 4.8
 * class reference. Dependency-free.
 *
 * The class data comes from doc/classes plus module and platform
 * doc_classes XML. GDScript keywords, annotations, and utility functions are
 * read from the same source tree's modules/gdscript sources, so the snapshot
 * never carries a hand-maintained language list forward from an older release.
 *
 * Source:
 *   https://github.com/godotengine/godot/tree/4.8-stable/doc/classes
 *   https://github.com/godotengine/godot/blob/4.8-stable/modules/gdscript/gdscript_tokenizer.cpp
 *   https://github.com/godotengine/godot/blob/4.8-stable/modules/gdscript/gdscript_parser.cpp
 *   https://github.com/godotengine/godot/blob/4.8-stable/modules/gdscript/gdscript_utility_functions.cpp
 *
 * Usage:
 *   node plugins/godot-dev/scripts/build-api-index-4x.ts --source <checkout-or-doc-tree> [--gdscript-source <modules/gdscript>] [--out <file>]
 *   node plugins/godot-dev/scripts/build-api-index-4x.ts --ref 4.8-stable [--out <file>]
 */

import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const defaultOut = path.join(root, 'references', 'godot-4x', 'api-4.8.json');
const ref = valueOf('--ref') ?? '4.8-stable';
const out = path.resolve(valueOf('--out') ?? defaultOut);
const commit = valueOf('--commit');
const sourceDir = valueOf('--source');
const gdscriptSource = valueOf('--gdscript-source');
const engineVersion = ref.replace(/-stable$/, '');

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

const LANGUAGE_FILES = [
  'gdscript_tokenizer.cpp',
  'gdscript_parser.cpp',
  'gdscript_utility_functions.cpp',
] as const;

function languageSourcesFromTree(tree: Map<string, Buffer>): Map<string, string> {
  const sources = new Map<string, string>();
  for (const [name, data] of tree) {
    const match = /^[^/]+\/modules\/gdscript\/([^/]+\.cpp)$/.exec(name);
    if (match && (LANGUAGE_FILES as readonly string[]).includes(match[1] ?? '')) {
      sources.set(match[1] as string, data.toString('utf8'));
    }
  }
  return sources;
}

async function languageSourcesFromDir(directory: string): Promise<Map<string, string>> {
  const sources = new Map<string, string>();
  for (const file of LANGUAGE_FILES) {
    sources.set(file, await readFile(path.join(directory, file), 'utf8'));
  }
  return sources;
}

function languageIndex(globalTypes: string[], sources: Map<string, string>): LanguageIndex {
  const missing = LANGUAGE_FILES.filter((file) => !sources.has(file));
  if (missing.length) {
    throw new Error(
      'missing GDScript language source ' + missing.join(', ') +
      '; pass --gdscript-source <modules/gdscript> or use --ref so the source tree is downloaded',
    );
  }
  const keywords = parseKeywords(sources.get('gdscript_tokenizer.cpp') as string);
  const annotations = parseAnnotations(sources.get('gdscript_parser.cpp') as string);
  const builtinFunctions = parseUtilityFunctions(sources.get('gdscript_utility_functions.cpp') as string);
  return {
    keywords: uniqueSorted(keywords),
    annotations: uniqueSorted(annotations),
    builtinFunctions: uniqueSorted(builtinFunctions),
    builtinTypes: uniqueSorted(globalTypes),
    languageSource: 'parsed from the ' + ref + ' modules/gdscript sources',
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
  let languageSources: Map<string, string>;
  if (sourceDir) {
    files = await collectFromTree(sourceDir);
    languageSources = gdscriptSource
      ? await languageSourcesFromDir(gdscriptSource)
      : new Map();
  } else {
    tree = await downloadSource();
    files = [];
    languageSources = languageSourcesFromTree(tree);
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
  const language = languageIndex(builtinTypesFromGlobalScope(globalScopeXml), languageSources);
  const index = {
    schemaVersion: 1,
    engine: 'godot',
    engineVersion,
    ref,
    commit: commit ?? '6b1d9928daae3867beddb1110a99468b4b09cf34',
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
        ' bytes) for Godot ' +
        engineVersion +
        ' at ' +
      ref,
  );
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
