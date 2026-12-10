# Agent Note: Use RAEA-native Codex lifecycle hooks

Status: implemented

## Problem

The RAEA Visual plugin invokes the installed `raea` CLI directly, but exposes
none of RAEA's native Codex lifecycle behavior. The former `raea-local` MCP
server was only a forwarding layer and failed its Codex handshake. RTK's useful
integration pattern is a small host hook that delegates work to a local CLI;
its Bash output condensation is RTK-specific and does not fit RAEA.

## Decision

Bundle the upstream `raea hook codex` command as a Codex plugin hook for
`SessionStart`, `UserPromptSubmit`, and `Stop`. The first two events deliver
pending notes from the RAEA app; `Stop` checks the active RAEA brief's goals.
These event names and output shapes are provided by the upstream RAEA CLI, not
reimplemented in AzSkills. The plugin calls the installed executable from
`PATH`; it does not install the engine or edit user-level Codex configuration.

Do not bundle `PreToolUse`: the upstream media-viewer redirect is specifically
for the RAEA Mac app and has no value on this Windows host. Do not bundle
`PostToolUse`: it does no after-save validation, and RAEA's render checks its
own output. Run `raea check` explicitly in the skill workflow instead of
checking on every tool call. Keep the retired MCP server removed.

## Alternatives considered

- Keep the plugin hook-free: preserves zero hook requirements, but discards
  RAEA's own pending-note and end-of-turn goal behavior despite the user's
  request to use the local CLI integration pattern.
- Install every upstream hook: adds a Mac-only pre-tool behavior and runs
  unnecessary checks on tool activity; it also duplicates behavior already
  gated by explicit workflow checks.
- Restore or repair the forwarding MCP service: preserves a second protocol
  boundary over the CLI and the failure mode that caused this work.
- Copy RTK's Bash hook: RAEA neither condenses nor rewrites shell output; this
  would change the plugin's identity and purpose.

## Consequences

RAEA lifecycle hooks require the local `raea` executable on `PATH` and Codex
hook review/trust. If users separately run `raea skills install --agent codex`,
they should pass `--no-hooks --no-mcp` to avoid installing a duplicate hook set
or optional MCP service into user configuration. The RAEA skill documents that
boundary. `visual-production` remains responsible for cross-engine narrative,
acceptance, and delivery.

## Verification

The Codex command-hook contract supports plugin-bundled manifests, event input
on stdin, `additionalContext` for session/prompt events, and `decision: block`
with `reason` for `Stop`. The upstream `raea hook codex` implementation handles
those events. On the installed `raea 0.1.17`, the command exited successfully
and emitted no hook response outside an RAEA workspace/project. Packaging tests
assert the three events delegate to the CLI and the plugin contains no RAEA
MCP server. The full repository validation is run for this change.

Sources: [Codex hooks](https://developers.openai.com/codex/hooks), [RAEA hook
implementation](https://github.com/shinyobjectz/raea/blob/a0b45f50a4ec7bfef92ed6199ad5347e91157645/apps/check/src/hook.rs),
and [the prior MCP retirement decision](../process/2026-12-11-retire-specialist-hooks-raea-mcp.md).
