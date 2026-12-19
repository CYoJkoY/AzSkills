import { identityViolation } from "../../plugins/delivery-loop/scripts/publication.ts";

const AUTOMATED_IDENTITY = /\b(?:codex|openai|chatgpt|claude|anthropic|copilot|gemini|deepseek|gpt(?:[- ]?\d[\w.-]*)?|ai|llm|assistant|agent)\b/i;

export function attributionViolation(value: string): string | null {
  const text = value.normalize("NFKC").replace(/\p{Cf}/gu, "");
  for (const line of text.split(/\r?\n|\\n|`n/)) {
    if (!AUTOMATED_IDENTITY.test(line)) continue;
    if (/(?:co[- ]?authored[- ]?by|signed[- ]?off[- ]?by|reviewed[- ]?by|authored[- ]?by|generated[- ]?by|assisted[- ]?by)\s*:/i.test(line)
      || /(?:generated|written|created|authored|assisted|powered|reviewed|implemented|made)\s+(?:by|with|using)\b/i.test(line)
      || /^\s*[-—_*\s]*(?:🤖\s*)?(?:codex|chatgpt|openai|ai assistant)\s*[-—_*\s]*$/i.test(line)
      || /\bsent from\s+(?:codex|chatgpt)\b/i.test(line)
      || /(?:由|使用|通过).*(?:生成|编写|创作|署名)|(?:生成|编写|署名)\s*[:：]/i.test(line)) {
      return "Automated attribution is blocked. Remove the generated-by/signature/co-author text; keep human credit.";
    }
  }
  return null;
}

export function contributorViolation(name: string, email: string): string | null {
  return identityViolation(name) || identityViolation(email)
    ? "Automated or missing Git contributor identity is blocked. Configure the human author and committer before retrying."
    : null;
}
