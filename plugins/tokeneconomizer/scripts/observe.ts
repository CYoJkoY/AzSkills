export function observe(event: Record<string, unknown>): Record<string, unknown> {
  const name = String(event.tool_name ?? '');
  if (!name || event.agent_id || event.tool_response == null) return {};
  const response = typeof event.tool_response === 'string' ? event.tool_response : JSON.stringify(event.tool_response);
  if (response.length < 16000 || /^mcp__context_mode__|^mcp__headroom__/.test(name) || /preview_only/.test(response)) return {};
  return { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext:
    'TokenEconomizer observed a large tool result. For the next authorized lookup, index an original file or retrieved slice with Context Mode and search it; use RTK for supported command previews or Headroom for raw repetitive data. Keep originals for exact recovery; do not compress this result again.' } };
}
