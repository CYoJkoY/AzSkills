# Agent Note: Medical manuscript writing joins the Writing plugin

Status: implemented

## Problem

The user asked for medical-paper writing to be integrated into the Writing
plugin, using two public medical-writing skill repositories as reference.
Writing already owned four document surfaces through one `document-writing`
contract, and a separate medical-writing skill would have repeated the same
install entry and routing problem the wiki integration solved. The upstream
repositories are large (dozens of skills each, with differing licenses on the
vendored checklists), so copying them would add hundreds of files and mixed
license obligations for a capability that is mostly writing discipline.

## Decision

Add a fourth branch, medical manuscript, to `document-writing`, with three
modes: `manuscript-write`, `manuscript-audit`, and `manuscript-revise`.
The module keeps the branch summary, and the detailed procedure lives in a
subordinate reference, `skills/modules/medical-manuscript.md`
(`status: reference`), with distilled material in
`plugins/writing/references/medical-manuscript/`: IMRAD section guides,
reporting-guideline selection, peer-review response, and medical English
precision.

The branch owns structure and prose: intake, outline, IMRAD ordering, claim
boundaries, guideline coverage, citation-placeholder discipline, and reviewer
response. It does not own statistical analysis or figure production, which
remain with their existing Skills, and it names those as routing targets rather
than duplicating them. Reporting checklists are summarized in own words with a
pointer to the official source, because several carry non-commercial licenses.

## Alternatives considered

- A standalone `medical-writing` plugin: more discoverable, but repeats the
  Writing install entry and splits one document-ownership boundary, against the
  established pattern.
- Vendoring both upstream repositories wholesale: fastest to assemble, but adds
  a large tree, mixed licenses, and much material outside the writing scope.
- Absorbing statistics and figure production into the branch: would make one
  skill own too much and duplicate existing modules.

## Consequences

Installing Writing now covers medical manuscript drafting, audit, and revision
alongside README, Steam, and wiki work. README, Steam, and wiki checks do not
apply to manuscripts, and manuscript gates do not apply to the other branches.
The integration is MIT-licensed material rewritten into AzSkills text; the
upstream projects are credited in `docs/THIRD_PARTY_NOTICES.md` with pinned
commits. Packaging regression asserts the modes, the contract link, and the
bundled references. Full verification uses the repository's `npm run check`.
