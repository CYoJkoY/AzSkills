# Final-file acceptance

Review the actual artifact, not confidence in the build script. Keep evidence
in `review/` or an existing project record, with tool/version, file revision,
page IDs, findings, repairs, and checks rerun. For review-only requests report
findings without changing files unless repairs are authorized.

## Separate the checks

| Layer | Inspect | Evidence required |
| :--- | :--- | :--- |
| Scientific/content | Claim ledger, titles, values, units, formulas, conditions, limitations, figure/source rights | Page and source locators; derivation checks |
| Structural | Package opens/parses, slide count/order, canvas, native objects, fonts, relationships, stale text, notes/media/links | Named checker and result; parsing is not visual acceptance |
| Rendered | Every final page, contact sheet, full-size pages and risky detail crops | Final-file renders, renderer name, page-specific inspection |
| Application/playback | Target application opens without repair; builds, navigation, transitions, media, animations work | Actual target-app test or explicit unverified status |
| Print | Physical dimensions, PDF fonts, annotations, per-image effective DPI, regions | Print preflight and PDF inspection, with limits |

Start with the contact sheet for sequence, density, rhythm, alignment and
consistency. Inspect every page at readable size, then zoom the dense charts,
equations, mechanisms, template edits, cover, conclusion, and poster regions.
Check clipped/overlapping text, unexpected wrapping, missing/broken glyphs,
font substitution, distorted/cropped evidence, tiny labels, misleading emphasis,
contrast, reading order and alt text where supported. Confirm sources and
notation are readable in the export, not only in an interactive tooltip.

Check stale placeholders together with overflow. Verify figure numbering,
active navigation, bibliography, speaker-note consistency, presenter identity,
and appendix boundaries. Do not overwrite the conclusion with a generic
"Thank you" ending. Image-only and noneditable elements must match the agreed
editing scope. PDF and PPTX must have compatible claims and intended page order.

## Repair loop and stopping conditions

For each defect record page/object, severity, expected condition, and what must
stay unchanged. Repair the authoritative content/design/build input; export
again and recheck affected pages and dependent content, plus whole-deck order.
Stop when no blockers remain and the agreed acceptance is evidenced. If a tool
or source is unavailable, name the blocked check and usable limits; do not
invent a passing result or perform endless identical checks.

For research work use the existing scientific-presentation rubric when
available: accuracy 25, logic/narrative 20, composition 15, figures 15,
color/type 10, consistency 5, presentation experience 5, file quality 5.
Below 80 is rejected, 80-84 needs revision, 85-89 is acceptable only with minor
defects, 90-100 is excellent. Explain scores with page-specific evidence;
unverified dimensions are unscored, not assumed perfect. Scores never override
a material scientific error, missing page, severe overflow, distorted chart,
or missing required rendering/application evidence.

## Delivery report

List final file and preview paths, source/build input paths, editable versus
preserved/image-only objects, performed checks with their results, unverified
target-app/playback/print checks, and unresolved questions. A successful build
may be reported as a build; it cannot be called a fully verified presentation.
