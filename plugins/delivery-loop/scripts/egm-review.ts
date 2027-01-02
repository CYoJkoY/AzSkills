import path from "node:path";
import { fileURLToPath } from "node:url";

export const EGM_PERSONAS = [
  "codebase_details",
  "comprehension",
  "design_critic",
  "implementation_readiness",
  "structural",
  "style",
] as const;

export type EgmPersona = (typeof EGM_PERSONAS)[number];

export interface EgmReviewerPlan {
  readonly id: string;
  readonly persona: EgmPersona;
  readonly instructionFile: string;
  readonly focus: string;
}

const instructionRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../agents");

const personaFocus: Record<EgmPersona, string> = {
  codebase_details: "repository conventions, existing interfaces, references, and scope completeness",
  comprehension: "user-visible behavior, documentation coherence, and missing acceptance cases",
  design_critic: "design assumptions, alternatives, operational risks, and unmet user needs",
  implementation_readiness: "actionable correctness, edge cases, and test coverage",
  structural: "module boundaries, coupling, dependency direction, and maintainability",
  style: "clarity, consistency, compatibility claims, and reader-facing details",
};

export function selectEgmPersonas(files: readonly string[]): readonly EgmPersona[] {
  const normalized = files.map((file) => file.replace(/\\/g, "/").toLowerCase());
  const documentationOnly = normalized.length > 0 && normalized.every((file) =>
    /(^|\/)(docs?|references?|skills?\/|templates?\/)|\.(md|mdx|rst|txt)$/.test(file));
  const designChange = normalized.some((file) =>
    /(^|\/)(architecture|designs?|decisions?)(\/|\.)|(?:^|\/)(prd|rfc|adr)[-.]/.test(file));

  if (designChange) return ["design_critic", "structural", "codebase_details"];
  if (documentationOnly) return ["comprehension", "style", "codebase_details"];
  return ["implementation_readiness", "codebase_details", "style"];
}

export function createEgmReviewPlan(files: readonly string[]): readonly EgmReviewerPlan[] {
  if (files.length === 0) {
    throw new Error("EGM review requires a non-empty cumulative diff");
  }
  return selectEgmPersonas(files).map((persona) => ({
    id: "egm-" + persona.replaceAll("_", "-"),
    persona,
    instructionFile: path.join(instructionRoot, persona + ".md"),
    focus: personaFocus[persona],
  }));
}

export function missingEgmReviewers(
  plan: readonly EgmReviewerPlan[],
  changedFiles: readonly string[],
  attestations: readonly {
    readonly id: string;
    readonly persona: string;
    readonly status: string;
    readonly freshContext: boolean;
    readonly filesRead: readonly string[];
  }[],
): readonly string[] {
  const normalize = (file: string) => file.replaceAll("\\", "/");
  const changed = new Set(changedFiles.map(normalize));
  return plan.filter((expected) => !attestations.some((reviewer) => {
    if (reviewer.id !== expected.id || reviewer.persona !== expected.persona ||
      reviewer.status !== "completed" || !reviewer.freshContext) return false;
    const files = reviewer.filesRead.map(normalize);
    return files.includes(normalize(expected.instructionFile)) && files.some((file) => changed.has(file));
  })).map((reviewer) => reviewer.id);
}
