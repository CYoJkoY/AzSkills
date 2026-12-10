# Agent Note: Retire the specialist hooks and drive RAEA from its CLI

Status: implemented

## Problem

The local RAEA service failed to start: Codex logged `MCP startup failed:
handshaking with MCP server failed: connection closed: initialize response` for
`raea-visual` / `raea-local`, even though the installed `raea` executable ran
correctly. The bundled MCP server only forwarded six CLI commands, so a broken
handshake blocked nothing that the agent could not already do.

Separately, the `scriptcat-mod-dev` and `godot-3-dev` hooks were re-examined.
ScriptCat's `UserPromptSubmit` hook only injected a pointer to its skill, and
Godot's `PreToolUse`/`PostToolUse` hooks ran the deterministic checker around
writes. Agent discovery from file types, metadata, APIs, and Chinese terms was
already reliable, so the hooks added routing surface without adding judgement
that the agent lacked.

## Decision

- Remove the `raea-local` MCP server (`plugins/raea-visual/.codex-plugin/mcp.json`
  and `plugins/raea-visual/mcp/raea-server.ts`). The `raea-visual` skill invokes
  the installed `raea` executable directly, with `raea doctor` / `raea fix` for
  diagnosis. `visual-production` keeps owning shared video routing and
  acceptance. This reverses the MCP decision in
  [the upstream-skills/Delivery Loop/RAEA note](2026-12-10-upstream-skills-delivery-raea.md);
  that note's other decisions stand.
- Remove the ScriptCat `UserPromptSubmit` hook (`scriptcat-hooks.json`,
  `scriptcat-intent.ts`, `src/guards/scriptcat-intent.ts`). Keep the skill's
  static checker and tests.
- Remove the Godot `PreToolUse`/`PostToolUse` hooks (`godot-3-dev-hooks.json`,
  `godot3-guard.ts`, `src/guards/godot3-guard.ts`). Keep the deterministic
  checker, its API snapshot, and its fixtures.
- Strengthen both skills instead: an explicit "Agent workflow" in
  `scriptcat-userscript` and an explicit "when to run it" checking workflow in
  `godot-3-dev` (after coherent edits, project-wide after deletions or renames,
  again on the final revision, then the Godot parser/project gate).

## Alternatives considered

- Repair the MCP server's handshake: possible, but it would keep a forwarding
  layer over a CLI the agent already runs, and every `raea` release would
  change the exposed tool set.
- Keep the hooks and fix only the failing service: leaves two hooks whose
  value the agent already covers through discovery, and does not address the
  user's observation that they are not necessary.
- Delete the hooks without strengthening the skills: reduces surface but
  loses the reminder to run the static checkers, which are the real value.

## Consequences

`raea-visual` no longer exposes MCP tools; a stale `raea-local` registration in
an existing install is unloaded after upgrading and starting a new Codex
session. Userscript and Godot work now depend on the agent following the skill
workflow rather than on hook enforcement, so the checker invocation is
documented with an absolute skill path and required at the end of each task.
The Godot write hook's pre-write prevention is gone; the checker now runs on
complete changes, which also lets it see deletions and renames that a
per-write hook could not.

Validation: the catalog and plugin manifests drop the hook and MCP entries,
packaging tests assert those files are absent, the skill validators and the
full test suite cover the retained checkers, and `raea --version` (0.1.17)
plus `raea check --at done` were verified against the installed CLI.
