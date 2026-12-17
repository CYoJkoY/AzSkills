# Eight-source distillation

Studied 2026-12-17. These are methodological references, not runtime
dependencies. AzSkills independently authors this contract and ships none of
their templates, scripts, example decks, fonts, figures, or prompt prose.
Links pin the inspected revisions so later changes do not silently redefine
the rationale. License observations apply only to these snapshots.

| Source and inspected revision | Strongest practice adopted | Adaptation / boundary |
| :--- | :--- | :--- |
| [MoSwwzc/evidence-slides](https://github.com/MoSwwzc/evidence-slides/tree/625833a7c859b41ccf1e35ccb21e0f7c461283f0) | Staged inventory -> claim ledger -> narrative -> plan -> variants -> render/audit; factual claims require source IDs | One storyboard and claim ledger; variants preserve claims; honest verification labels. No license grant found; methodology only. |
| [Gabberflast/academic-pptx-skill](https://github.com/Gabberflast/academic-pptx-skill/tree/9f2b703ffe8d1449851617665ab1ffb3516d54ac) | Takeaway titles, ghost-deck test, one primary exhibit, early research question, conclusion during Q&A | Time/word/font rules are heuristics; no mandatory outline approval or fixed white/navy skin. Root MIT license conflicts with proprietary wording in skill frontmatter; no upstream text/assets copied. |
| [M1n-n9/academic-ppt-master](https://github.com/M1n-n9/academic-ppt-master/tree/6825d33f2931b8894435b9bd25c08cfce3476ff0) | Strategist/executor handoff, project design baseline and per-page re-read, editable SVG-to-PPTX route | Use one existing baseline rather than duplicate lock files; verify resulting native objects. Root MIT; no converter, image service, watermark utility, or installer imported. |
| [MicDZ/paper-presentation-slides-skill](https://github.com/MicDZ/paper-presentation-slides-skill/tree/eddd50e3fb7bd3ae9ba3d6f7cd80aa29f7e8b3ae) | Visual anchors, method data flow, focus crops, formula notation box, title-vs-visible-evidence checks, provenance | Apply to requested PPTX rather than forcing the upstream HTML/Beamer theme; allow explicit table subsets only with honest selection and full backup evidence. Root MIT. |
| [fangyuanopus/literature-report-ppt-builder](https://github.com/fangyuanopus/literature-report-ppt-builder/tree/6d5289423070b2b12f7d77a09220901bd1bab535) | Paper-analysis contract, evidence strength/verb calibration, terminology, source figure readability, notes and question prep | Keep direct/indirect/preliminary/mechanism distinctions; reuse AzSkills scientific rubric rather than introduce a competing score. No fixed 20-page default or image-only route. Root MIT. |
| [MohamedBayan/scientific-poster-skill](https://github.com/MohamedBayan/scientific-poster-skill/tree/5282f7c7043fce59989d6dda2ec4a30b71be8fc2) | Physical canvas, large type, placed-size DPI, region inspection, editable source plus print PDF | Venue size overrides A0; vector charts preferred where preserved; no mandatory skin or generative upscaling of evidence. No license grant found; methodology only. |
| [jexinstar/research-presentation](https://github.com/jexinstar/research-presentation/tree/5c6a62ff294fee0c032e3584aac6142baaf96c6f) | Durable page brief, object handling choices, native editing, final-PPTX renders, separation of structural and full acceptance | Small revisions reuse existing records; ordinary sample pages do not create an approval ritual. No license grant found; methodology only. |
| [zouchenzhen/thesis-defense-pptx-skill](https://github.com/zouchenzhen/thesis-defense-pptx-skill/tree/7cf83b6fe264410aec39ab73d8cfa48f1c9a73bb) | Native-template cloning, thesis figure allow-list, dump-before-replace, stale-text plus overflow scans, contact-sheet-first inspection | Preserve original, assert replacements, inspect final app compatibility. Root Apache-2.0; no cloning scripts or university templates imported. |

## Where the synthesis lives

- [Evidence ledger](evidence-ledger.md): analysis, provenance, uncertainty,
  terminology, rights, exact values and derived calculations.
- [Narrative](deck-narrative.md): talk spine, page briefs, notation, notes,
  defenses and Q&A.
- [Production](pptx-production.md): editing decisions, baseline, template
  replacement and export fidelity.
- [Poster](poster.md): print size, typography, DPI and PDF checks.
- [QA](qa-gate.md): independent check layers and a bounded repair loop.

The shared principle is source-faithful communication with an inspectable
deliverable. Tool-specific packaging and repository-specific approval rituals
are not universal production rules.
