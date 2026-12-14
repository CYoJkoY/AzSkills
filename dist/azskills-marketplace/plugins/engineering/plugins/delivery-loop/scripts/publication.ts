const assistant = /\b(?:openai|anthropic|chatgpt|codex|claude|copilot|gemini|deepseek|grok|perplexity|mistral|qwen|llama|cursor|windsurf|devin|aider|codeium|tabnine|gpt(?:[- ]?\d\w*)?|o[134]-(?:mini|preview|pro)|ai[- ]?(?:agent|assistant|bot))\b/i;
const bot = /\[bot\]|\b(?:bot|ai|llm)\b|(?:codex|copilot|claude|chatgpt|assistant)bot\b/i;
const attribution = /\b(?:generated|written|created|authored|assisted|powered|reviewed|implemented)\s+(?:by|with|using)\s+(?:an?\s+)?(?:ai|llm|the agent)\b|\b(?:ai|llm)[ -](?:generated|assisted|authored)\b|(?:由\s*)?(?:AI|大模型)\s*(?:生成|编写|辅助)|^\s*(?:[-*]\s*)?(?:reviewer|review engine|generated-by|assisted-by)\s*:/im;
const credentials = /\b(?:sk-[\w-]{12,}|AIza[\w-]{30,}|hf-[\w-]{20,}|github-pat-[\w-]{20,}|gh[pousr]-[\w]{20,}|xox[baprs]-[\w-]{20,}|eyJ[\w-]{20,}\.[\w-]{10,}\.[\w-]{10,}|bearer\s+[\w.+/-]+)|\b(?:authorization|(?:[\w-]+[_-])?api[_ -]?key|access[_ -]?token)["'` ]*[:=]\s*\S/i;
const service = /\b(?:(?:[\w-]+[_-])?(?:base[_ -]?url|api[_ -]?(?:base|endpoint)|model(?:[_ -]?id)?|provider|proxy[_ -]?url)|(?:ai|llm)[ _-]?(?:endpoint|service))["'` ]*[:=]\s*\S|https?:\/\/[^\s/]+\/(?:[^\s/]+\/)*(?:chat\/completions|responses|messages|models)(?:\b|\/)|\b(?:api\.(?:openai\.com|anthropic\.com|mistral\.ai|groq\.com|deepseek\.com|x\.ai)|openrouter\.ai|generativelanguage\.googleapis\.com)\b/i;

function normalize(text: string): string {
  return text.normalize("NFKC").replace(/\p{Cf}/gu, "").replaceAll("_", "-");
}

export function identityViolation(value: string): boolean {
  const identity = normalize(value);
  return !identity.trim() || assistant.test(identity) || bot.test(identity);
}

export function publicationViolation(value: string): string | null {
  const text = normalize(value);
  if (credentials.test(text) || service.test(text)) return "private service configuration or credential";
  if (attribution.test(text)) return "automated attribution or internal review metadata";
  for (const match of text.matchAll(/\b(?:co-authored-by|signed-off-by|reviewed-by|authored-by|contributors?)\s*:\s*([^\r\n]*)/gi)) {
    if (identityViolation(match[1] ?? "")) return "automated contributor identity";
  }
  if (assistant.test(text)) return "service or model identity";
  return null;
}

export function requirePublic(...fields: string[]): void {
  for (const field of fields) {
    const violation = publicationViolation(field);
    if (violation !== null) throw new Error("Publication blocked: " + violation + ". Remove it before retrying.");
  }
}
