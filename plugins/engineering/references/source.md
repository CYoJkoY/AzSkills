# Source and adaptation

The engineering decision-note workflow is adapted from
[czm15053/write-notes-like-deepseek](https://github.com/czm15053/write-notes-like-deepseek),
specifically [revision 72573a5b179de7798bbb7c4aeacdc0df6bf62439](https://github.com/czm15053/write-notes-like-deepseek/tree/72573a5b179de7798bbb7c4aeacdc0df6bf62439/skills/write-notes-like-deepseek).
The upstream author credits
[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)
as the methodological source. This is an AzSkills adaptation, not an official
DeepSeek integration or an unmodified upstream distribution.

Preserved ideas: judge whether a note is needed first; search prior decisions;
use lifecycle/class paths; update facts in place; preserve reversed rationales;
record real alternatives and consequences; promote proposals with the code;
freeze archives; validate mechanically without pretending to validate meaning.

Project adaptations: new decision records live under `docs/decisions`, with
compatibility for existing `.agents/notes` trees and explicit roots. Existing
design documents and ADRs retain authority; a separate note is unnecessary when
they already maintain the rationale. Usage documentation and decision records
link to each other when their readers need different information.

AzSkills supplies independently implemented Node.js validators and Codex hooks,
uses the host's supported native goal tools for automatic goal selection, and
preserves repository conventions and existing implementation authorization.
The upstream mandatory confirmation ritual is not imported. The optional HTML
board, anchor-report scripts, and upstream CI installer are not bundled; use the
upstream project if those separate utilities are desired. No upstream source
scripts or assets are vendored.

The upstream README declares MIT, but its tree at the revision above contains
no LICENSE file. This record does not invent an upstream copyright notice or
claim to have verified a missing license text. Recheck upstream licensing before
vendoring its code or assets. The surrounding AzSkills repository license
continues to govern AzSkills-authored implementation.
