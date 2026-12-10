#!/usr/bin/env node

import { spawn } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';

interface Tool {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
}

const stringProperty = (description: string): Record<string, unknown> => ({type: 'string', description});
const tools: readonly Tool[] = [
  {name: 'raea_context', description: 'Read RAEA project context and suggested guides.', inputSchema: {type: 'object', properties: {project: stringProperty('Project path or identifier; defaults to the current project.')}, additionalProperties: false}},
  {name: 'raea_check', description: 'Run RAEA checks against a composition or render.', inputSchema: {type: 'object', properties: {targets: {type: 'array', items: {type: 'string'}, description: 'Files to check; omit to check the current project.'}, stage: {type: 'string', enum: ['edit', 'render', 'publish', 'done'], description: 'Moment to check at.'}, goal: stringProperty('Check one goal of the brief by name.'), json: {type: 'boolean', description: 'Return the machine-readable report.'}}, additionalProperties: false}},
  {name: 'raea_goal', description: 'Inspect or advance project goals and tasks.', inputSchema: {type: 'object', properties: {action: {type: 'string', enum: ['next', 'tasks'], description: 'Goal command to run.'}, project: stringProperty('Project directory; defaults to the current project.')}, required: ['action'], additionalProperties: false}},
  {name: 'raea_guide', description: 'Read an installed RAEA guide.', inputSchema: {type: 'object', properties: {name: stringProperty('Guide name; omit to list guides.')}, additionalProperties: false}},
  {name: 'raea_show', description: 'Present a local artifact to the RAEA app for human review.', inputSchema: {type: 'object', properties: {files: {type: 'array', items: {type: 'string'}, minItems: 1, description: 'Local artifact paths.'}, title: stringProperty('Optional review title.'), ask: stringProperty('Optional review question.')}, required: ['files'], additionalProperties: false}},
  {name: 'raea_render', description: 'Render a local RAEA composition. Output and composition paths must stay within the current project.', inputSchema: {type: 'object', properties: {composition: stringProperty('Composition file path.'), output: stringProperty('Output file or directory path.'), quality: {type: 'string', enum: ['draft', 'high', 'master'], description: 'Render quality.'}}, required: ['composition', 'output'], additionalProperties: false}},
];

function respond(id: unknown, result: unknown): void {
  process.stdout.write(JSON.stringify({jsonrpc: '2.0', id, result}) + '\n');
}

function fail(id: unknown, code: number, message: string): void {
  process.stdout.write(JSON.stringify({jsonrpc: '2.0', id, error: {code, message}}) + '\n');
}

function withinProject(file: string): string {
  const root = path.resolve(process.cwd());
  const resolved = path.resolve(root, file);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) throw new Error('Path must stay inside the current RAEA project.');
  return path.relative(root, resolved);
}

function runCli(args: readonly string[], timeout = 120_000): Promise<{stdout: string; stderr: string; code: number}> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.RAEA_CLI ?? 'raea', [...args], {cwd: process.cwd(), windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe']});
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill(), timeout);
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk; });
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('close', (code) => { clearTimeout(timer); resolve({stdout, stderr, code: code ?? 1}); });
  });
}

async function callTool(name: string, args: unknown): Promise<string> {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) throw new Error('Tool arguments must be an object.');
  const input = args as Record<string, unknown>;
  let command: string[];
  if (name === 'raea_context') command = ['context', typeof input.project === 'string' ? withinProject(input.project) : '.'];
  else if (name === 'raea_check') {
    const targets = Array.isArray(input.targets) ? input.targets : [];
    if (!targets.every((target) => typeof target === 'string')) throw new Error('targets must be an array of paths.');
    command = ['check', ...targets.map((target) => withinProject(target as string)), ...(typeof input.stage === 'string' ? ['--at', input.stage] : []), ...(typeof input.goal === 'string' ? ['--goal', input.goal] : []), ...(input.json === true ? ['--json'] : [])];
  }
  else if (name === 'raea_goal') command = ['goal', input.action === 'next' ? 'next' : input.action === 'tasks' ? 'tasks' : (() => { throw new Error('Unsupported goal action.'); })(), ...(typeof input.project === 'string' ? [withinProject(input.project)] : [])];
  else if (name === 'raea_guide') command = ['guide', ...(typeof input.name === 'string' && input.name ? [input.name] : [])];
  else if (name === 'raea_show') {
    if (!Array.isArray(input.files) || input.files.length < 1 || !input.files.every((file) => typeof file === 'string')) throw new Error('files must be a non-empty array of paths.');
    command = ['show', ...input.files.map((file) => withinProject(file as string)), ...(typeof input.title === 'string' ? ['--title', input.title] : []), ...(typeof input.ask === 'string' ? ['--ask', input.ask] : [])];
  } else if (name === 'raea_render') {
    if (typeof input.composition !== 'string' || typeof input.output !== 'string') throw new Error('composition and output are required.');
    command = ['render', withinProject(input.composition), '-o', withinProject(input.output), ...(typeof input.quality === 'string' ? ['--quality', input.quality] : [])];
  } else throw new Error('Unknown tool.');
  const result = await runCli(command, name === 'raea_render' ? 600_000 : 120_000);
  const text = [result.stdout.trim(), result.stderr.trim()].filter(Boolean).join('\n');
  return JSON.stringify({exitCode: result.code, output: text});
}

async function handle(message: unknown): Promise<void> {
  if (message === null || typeof message !== 'object' || Array.isArray(message)) return;
  const request = message as Record<string, unknown>;
  const id = request.id;
  if (typeof request.method !== 'string') return;
  if (request.method === 'notifications/initialized' || request.method === 'notifications/cancelled') return;
  if (request.method === 'initialize') {
    respond(id, {protocolVersion: '2024-11-05', capabilities: {tools: {}}, serverInfo: {name: 'raea-visual', version: '0.2.0'}});
  } else if (request.method === 'ping') respond(id, {});
  else if (request.method === 'tools/list') respond(id, {tools});
  else if (request.method === 'tools/call') {
    const params = request.params as Record<string, unknown> | undefined;
    try {
      const text = await callTool(String(params?.name ?? ''), params?.arguments);
      respond(id, {content: [{type: 'text', text}], isError: false});
    } catch (error) {
      respond(id, {content: [{type: 'text', text: error instanceof Error ? error.message : String(error)}], isError: true});
    }
  } else if (id !== undefined) fail(id, -32601, 'Method not found.');
}

async function main(): Promise<void> {
  const input = readline.createInterface({input: process.stdin, crlfDelay: Infinity});
  for await (const line of input) {
    if (!line.trim()) continue;
    try {
      await handle(JSON.parse(line) as unknown);
    } catch (error) {
      process.stderr.write((error instanceof Error ? error.message : String(error)) + '\n');
    }
  }
}

void main();
