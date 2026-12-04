# Presentation and video production charter

`visual-production` is the quality umbrella for presentation and video work,
including work implemented by a specialist or a native presentation tool.
It owns the audience, argument, visual direction, quality gates, and final
delivery contract. An engine specialist owns implementation inside its engine.
Apply this charter before choosing that implementation and again at delivery.

## Brief and direction

Read existing work before editing. Preserve the requested format, engine,
brand, facts, language, and intentional design. A repair request does not
authorize a redesign or a switch of engine.

Establish the audience, purpose, one central claim, supporting evidence,
desired ending, delivery surface, and duration. For slides, define page/stage
geometry and navigation; for video, define aspect ratio, resolution, FPS,
duration, audio/captions, safe areas, codec, and required variants. Use the
existing brief or reasonable defaults for reversible decisions.

Choose a coherent visual direction: typography, hierarchy, palette, spacing,
image treatment, and motion language. Follow a supplied design system; derive
the direction from the subject when none exists. Write the slide outline or
shot storyboard before implementation. Each slide or scene advances the
argument, and each transition has a purpose.

## Route the implementation

| Deliverable | Implementation owner |
| :--- | :--- |
| Responsive HTML report or fixed-stage HTML deck | Bundled `frontend-slides` contract |
| Remotion composition or browser-based DOM/SVG/data video | Bundled `remotion-production` contract |
| RAEA project, RAEA requested by name, or RAEA selected for its engine capabilities | Separately installed `raea-visual` specialist |
| Another native presentation/video format | The matching tool/skill, under this charter |

Honor an explicit engine choice or existing project. When choosing a new engine,
RAEA is useful for GPU/Bevy scenes, footage timed to spoken words, beat maps,
and local sound construction; Remotion is useful for a browser React/DOM/SVG
pipeline. Their capabilities overlap: these are selection reasons, not bans.
Assign one timing owner inside each video composition.

For RAEA, load the installed `raea-visual` skill using its advertised location.
It is a separate marketplace plugin, not a bundled module or a nested folder
inside this plugin. If missing, report that `raea-visual` must be installed
alongside `visual-production`; keep the brief and storyboard ready and do not
silently substitute another engine or claim an unrendered piece is finished.

## Handoff to and from RAEA Visual

Give `raea-visual` the brief/storyboard, approved direction, brand and asset
paths, footage/transcripts, audio plan, output specifications, and acceptance
criteria. Let it resolve the installed RAEA version, workspace/project,
composition APIs, engine-specific checks, and render commands.

Receive composition/project paths, renders, inspected stills and timestamps,
the full export review, check results, and any remaining defects. Review that
evidence against this charter. Story, hierarchy, pacing, or clarity defects
return to the specialist as concrete scene/frame changes; engine checks alone
do not establish communication quality. Keep engine commands and SDK details
in the specialist so the two plugins have complementary responsibilities.

## Quality and delivery gates

- The piece communicates the brief's central claim and ends as intended;
  factual claims, labels, units, names, and citations match the supplied sources.
- Typography, contrast, density, alignment, imagery, and visual continuity
  remain readable at the actual viewing size. Use licensed, attributable assets.
- Inspect the actual rendered pages or frames, not only source code. Include
  scene boundaries, transitions, text-heavy states, and all required variants.
  Fix clipping, overlap, unreadable text, placeholder assets, and broken links.
- For video, watch the complete export and check pacing, audio balance,
  captions, synchronization, safe areas, and accessibility alongside engine
  checks. For interactive decks, exercise navigation and the requested export.
- Verify dimensions, page count or duration, frame rate, codec, audio/caption
  tracks, and playback/portability as applicable to the requested format.
- Deliver the artifact paths, editable source, review/check evidence, and
  remaining limitations. Separate blocked verification from passing evidence.
  Publishing or sharing externally requires the user's authorization.
