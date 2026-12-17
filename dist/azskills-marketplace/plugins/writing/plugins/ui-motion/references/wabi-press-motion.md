# Wabi Press Motion Grammar

Load this reference when motion needs to express the AzSkills Wabi Press
identity or when a UI motion idea must transfer into a rendered film. The
`ui-motion` contract remains the owner of interface behavior;
`remotion-production` owns rendered time and composition. This reference
connects their craft without creating a new runtime, token scale, or timing
authority.

## Design intent

Wabi Press motion behaves like an attentive editor handling a printed page:
quiet at rest, precise when called, and clear about what changed. Paper and ink
are a visual metaphor, not a requirement to add paper textures, simulated
weight, or period effects. Use existing product colors, type, and motion tokens.

Apply these principles in order:

1. **Meaning before movement.** Name the state change, relation, or fact motion
   reveals. Keep the state legible without animation; motion cannot be the sole
   status signal.
2. **Stillness is the base state.** Animate the minimum region and duration
   needed. Reserve continuous motion, particles, parallax, and flourish for a
   specific explanatory role; remove them when they compete with reading.
3. **One visual sentence at a time.** Give each beat one primary action. Let
   supporting details follow through a short, readable stagger, not a burst of
   simultaneous effects. Keep headings and active reading text still.
4. **Carry identity across change.** When a page, object, or value moves, preserve
   a recognizable anchor, origin, direction, or shape relationship. Choose a
   crossfade, shared element, morph, or cut because of the relationship it
   communicates, not because the effect is available.
5. **Settle with restraint.** Use direct easing for routine UI and spring motion
   only when gesture velocity or physical continuity adds meaning. Keep overshoot
   exceptional. In a film, compose distinct holds and accelerations rather than
   making every element feel springy.
6. **Finish in a stable pose.** Entry, intermediate state, exit, and interruption
   must all be intentional. A loop needs a reason, a bounded visual footprint,
   and a static or reduced-motion equivalent.

## Build a motion score

Before implementation, describe a sequence as:

```text
purpose → anchor → action → cadence → settled state → fallback
```

For a group, add ordering and overlap explicitly:

```text
items + order rule + stagger interval + total duration + interaction remains available
```

Choose parallel motion when properties must resolve together; choose sequence
when order explains meaning; choose a small stagger when a group should be read
as related parts. Do not let a stagger block input or extend the perceived
duration without a reason. A stagger value is a scheduling choice, not a token
or a signature effect.

## One picture, two clocks

### Live interface

- `ui-motion` owns purpose, frequency, host tokens, input capability, reduced
  motion, interruption, and rendered UI verification.
- Prefer CSS transitions or another host-native mechanism for simple state
  changes. Use a motion library only for a concrete need such as gesture
  velocity, coordinated layout, or an existing project convention.
- Retarget from the current visual state when users can act again before motion
  finishes. A cancel, reverse, or new destination must not replay stale entry
  choreography.
- Keep the feedback immediate. Frequency, focus, keyboard/touch behavior, and
  reduced-motion parity take precedence over expressive timing.

### Rendered composition

- `remotion-production` owns frame, scene, and render authority. Derive every
  render-critical property from the requested frame; a browser clock, timer,
  `requestAnimationFrame`, or autoplaying library cannot decide captured pixels.
- Compose timing as data: named beats, frame ranges, holds, overlaps, and
  easing. Resolve the same frame to the same scene state on every render and
  seek.
- Separate scene orchestration, visual geometry, and output encoding. Keep
  drawing in an appropriate SVG, Canvas, WebGL, or DOM scene layer; do not make
  the drawing backend a second timeline.
- Treat Lottie or another authored animation as a placed asset with a known
  animation/segment, start frame, duration, playback rate, and tested fallback.
  Check the actual renderer and features in the target render path.
- Treat GIF as a constrained delivery format: design palette, transparency,
  frame delay, loop behavior, and temporal color stability deliberately. Review
  the encoded output, not only source frames.
- Seed procedural variation and hold layout, fonts, and external assets stable
  across frame renders. Prefer cached or precomputed geometry when rebuilding
  it per frame adds cost without changing the picture.

## Choose mechanisms by role

| Need | Useful technique | Boundary |
| :--- | :--- | :--- |
| Repeated numeric values | One interpolation model for related properties | Keep current-value retargeting for interactive UI; make frame calculation pure in rendered work |
| Complex beat order | Parallel, sequence, overlap, delay, and loop combinators | Declare the schedule; do not hide timing in action callbacks |
| Spring or gesture response | Velocity-aware spring with explicit settling behavior | Use for interaction continuity; do not make physical simulation nondeterministic in a render |
| A designed vector moment | Authored Lottie or vector scene | Pin asset, segment, renderer support, and fallback |
| Interactive 2D tool | Scene graph with grouped layers, local transforms, event targets, and selective caching | Choose SVG/Canvas/WebGL by interaction, export, resolution, and performance needs |
| CSS/3D mixed scene | Composable elements or behaviors with a clear lifecycle | Keep semantics and accessibility in DOM; test backend and device constraints |
| Animated diagram | Semantic objects and relations | Animate the explanation; preserve labels and data meaning |
| Compact raster delivery | Explicit quantization, palette mapping, frame timing, and encoding | Check palette flicker, transparency edges, size, and playback in target clients |

These are transferable design techniques, not a mandate to adopt the source
libraries. Select one owner for each property and scene clock. Use an existing
project engine when it already provides the needed behavior.

## Verification

For interfaces, inspect first frame, transition, settled frame, rapid reversal,
keyboard and touch operation, reduced motion, and realistic load. For rendered
work, inspect first, middle, boundary, and final frames; seek backward and
forward; render the same frame repeatedly; and review the encoded delivery at
normal speed and at reduced playback speed. Check that timing, text, color,
silhouette, and contrast remain readable and that all nondecorative state is
understandable when motion is absent.

## Source synthesis

The provenance table in [`docs/THIRD_PARTY_NOTICES.md`](../../../docs/THIRD_PARTY_NOTICES.md#motion-systems-study-december-2026)
records the pinned repositories. In brief, this grammar synthesizes:

- AffectUI's calm, task-specific agent status presentation and source-owned
  components.
- Lottie Web's authored asset pipeline and segment controls.
- Motion Canvas and Manim's composable timing, parallel/serial groups, and
  explicit sequence scheduling.
- Anime.js's concise property choreography and ordered staggering.
- Remotion Agent Skills' frame-local derivation, render constraints, and
  verification-led guidance.
- Konva and Two.js's scene graph and renderer-aware drawing models; LUME's
  composable HTML graphics and behaviors.
- Motion's gesture, layout, and scroll-linked capabilities; Ola and Shifty's
  focused interpolation primitives.
- TweenJS's deterministic timed steps versus discrete side-effect actions.
- gifenc's explicit palette and indexed-frame export pipeline.

The sources offer different tools and clocks. Their shared value is explicit
ownership: represent the scene and schedule clearly, choose a mechanism suited
to its output, and verify the resulting frames in their actual context.
