#!/usr/bin/env node
/*
 * Codex hook shell over the host-neutral GPT with Taste steer core.
 *
 * All the judgement lives in `src/guards/steer.ts`. This file only supplies the
 * Codex boundary: stdin JSON, argv, `PLUGIN_DATA`, the prompt and child-turn
 * files on disk, the audit log, and stdout.
 *
 * Every route failure is reported on stderr as
 * `GPT with Taste Hook [<code>]: <message>` with exit code 1, exactly as before.
 */

import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {
  auditRecord,
  evaluateHook,
  fail,
  fallbackEvent,
  fallbackHook,
  fallbackRoute,
  needsChildState,
  parseEvent,
  type Route,
  type SteerIo,
  type SteerOptions,
} from '../../../../src/guards/steer.ts';
import {errorCode, errorMessage} from '../../../../src/runtime.ts';
import type {HookEvent} from '../../../../src/types.ts';
import {withDisposition, type HookResult} from '../../hooks/hook-result.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The only host I/O the core needs: prompt text, child-turn state, and audit appends. */
const io: SteerIo = {
  stat(location) {
    return {directory: fs.statSync(location).isDirectory()};
  },
  readText(file) {
    return fs.readFileSync(file, 'utf8');
  },
  writeText(file, text) {
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, text);
  },
  removeFile(file) {
    fs.unlinkSync(file);
  },
};

function audit(event: HookEvent | undefined, route: Route | null, fallback: boolean, reason: string, emitted: boolean): void {
  const auditFile = process.env.GPT_WITH_TASTE_HOOK_AUDIT;
  if (!auditFile) return;
  try { fs.appendFileSync(auditFile, JSON.stringify(auditRecord(event, route, fallback, reason, emitted)) + '\n'); }
  catch (error) { process.stderr.write(`GPT with Taste Hook [AUDIT_WRITE_FAILED]: ${errorMessage(error)}\n`); }
}

export function steerStep(input: string, argv: readonly string[] = []): HookResult {
  let event: HookEvent | undefined;
  let fallback = false;
  let route: Route | null = null;
  try {
    const fallbackName = fallbackRoute([...argv]);
    fallback = input.trim() === '';
    if (fallback && !fallbackName) fail('MISSING_METADATA', 'Expected a Codex hook event JSON object on stdin');
    event = fallback ? fallbackEvent(fallbackName) : parseEvent(input);
    const stateRoot = process.env.PLUGIN_DATA;
    if (!fallback && needsChildState(event) && !stateRoot?.trim()) fail('MISSING_METADATA', `${event.hook_event_name} requires nonempty PLUGIN_DATA for initial child-turn dedup`);
    if (fallback) fallbackHook(fallbackName);
    const options: SteerOptions = {prompts: path.join(root, 'prompts'), dataDirectory: stateRoot ?? null, io};
    const result = evaluateHook(event, options);
    route = result.route;
    audit(event, route, fallback, result.reason, Boolean(result.response.hookSpecificOutput));
    return {stdout: result.response as unknown as Record<string, unknown>};
  } catch (error) {
    const code = errorCode(error) ?? 'HOOK_FAILED';
    audit(event, route, fallback, code, false);
    return withDisposition({stderr: `GPT with Taste Hook [${code}]: ${errorMessage(error)}`, exitCode: 1}, 'advisory');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  let input = '';
  for await (const chunk of process.stdin) input += String(chunk);
  const result = steerStep(input, process.argv.slice(2));
  if (result.stdout !== undefined) process.stdout.write(JSON.stringify(result.stdout) + '\n');
  if (result.stderr !== undefined) process.stderr.write(result.stderr + '\n');
  if (result.exitCode !== undefined) process.exitCode = result.exitCode;
}
