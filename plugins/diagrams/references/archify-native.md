# Native Authoring with the Local Archify Toolchain

This reference distils `tt-a1i/archify` (Apache-2.0, pinned in
`docs/THIRD_PARTY_NOTICES.md`). The upstream renderer, CLI, examples, and tests
are not vendored. When a local Archify installation is present, use it as the
authoring engine; otherwise the same discipline applies to hand-authored SVG.

## The loop

1. **Choose the artifact** the request needs: one diagram, a delta against an
   existing diagram, or a code-analysis investigation.
2. **Native authoring.** Pick the type, read only that type's schema and one
   example, then write the complete candidate in one pass. Do not draft
   fragments and hope the validator assembles them.
3. **Finalize once on the whole candidate.** `finalize` runs validate, deliver,
   check, and browser-check in order, and stops at the first failing gate.
4. **Repair from evidence.** Read the compact stdout or the
   `evidence.summaryReceipt`, fix the reported issue, and re-run the complete
   command. Never hand-edit a generated artifact.

## Exit codes and receipts

- A non-zero exit is never success, whatever the console text suggests.
- A passing receipt is the only proof that validate, deliver, check, and
  browser-check all passed. Quote the receipt, not your optimism.
- Repair rounds are counted per issue, keyed by code, subject, stage, and
  evidence. After two failed repairs of the same issue, stop guessing and
  inspect the geometry or the contract itself.

## Source faithfulness

Mermaid and other sources are read for topology and meaning only. Re-author the
composition in the native schema; do not mechanically render the source's
styling, auto-layout, or default geometry.

`meta.locale` changes renderer chrome text only. It does not translate the
content you authored; author labels in the requested language yourself.

## Type inventory

The native types are architecture, workflow, sequence, dataflow, lifecycle,
erd, tree, class, timeline, and waterfall. Choose by the dominant relationship,
not by familiarity.

## Code analysis is a separate mode

Repository investigation (`code-analysis prepare`) gathers evidence about
directories, dependencies, ownership, and entry points. It is not part of an
ordinary diagram request. Run it when the request is about understanding a
codebase, then choose one drawable type for the result.

## Without the toolchain

When Archify is not installed, author SVG directly using the geometry rules in
`diagram-design.md`, render it with an available browser or SVG renderer, and
inspect the result. Report that the native gate did not run.
