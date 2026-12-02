/**
 * The task families `azskills_apply` promises to answer with a contract.
 *
 * A promise in a prompt guideline is a mechanism, not a description: the model calls
 * the tool because the sentence names the work. So the sentence is built from this
 * table instead of being written beside it, and every row must actually load its
 * workflow — `src/routing-confidence.ts` fails the build if one stops, and the Pi
 * extension tests drive each row through the tool.
 *
 * A family belongs here only when a request in its own words clears
 * `WORKFLOW_CONFIDENCE`. Design, localization, visual assets and stack choices do
 * not: their requests match loosely, so they stay a map first — `azskills_route`
 * names the workflow, then `azskills_apply` loads it by name.
 */
export interface WorkflowFamily {
  /** How the prompt guideline names the family. */
  readonly label: string;
  /** A request a user would actually type for it. */
  readonly request: string;
  /** The workflow that must answer that request. */
  readonly module: string;
}

export const WORKFLOW_FAMILIES: readonly WorkflowFamily[] = [
  {
    label: "Godot 3 scenes and GDScript",
    request: "add a double jump to the player scene in godot 3",
    module: "godot-3-dev",
  },
  {
    label: "Windhawk mods",
    request: "write a windhawk mod that hides the search box",
    module: "windhawk-mod-dev",
  },
  {
    label: "ScriptCat userscripts",
    request: "write a scriptcat userscript that skips the intro",
    module: "scriptcat-userscript",
  },
  {
    label: "deterministic video with Remotion",
    request: "render a deterministic remotion video",
    module: "remotion-production",
  },
  {
    label: "README and documentation writing",
    request: "write a README for this repository",
    module: "document-writing",
  },
  {
    label: "scientific figures",
    request: "add a scientific figure to the paper",
    module: "scientific-figures",
  },
  {
    label: "issue-to-merge delivery",
    request: "run the delivery loop for issue 12",
    module: "delivery-loop",
  },
];

/** The family labels as one English list, for the prompt guideline sentence. */
export const workflowFamilyList = (): string => {
  const labels = WORKFLOW_FAMILIES.map((family) => family.label);
  if (labels.length <= 1) return labels.join("");
  return labels.slice(0, -1).join(", ") + " and " + labels[labels.length - 1];
};
