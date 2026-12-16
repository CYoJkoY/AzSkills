# Motion Composition Reference

Load this reference for `remotion-production` `build` and `review` modes when
composing scene motion. The canonical `remotion-production` contract owns scope,
gates, and output. This reference supplies composition-level motion detail
only.

For short (10-60 s) product, launch, or UI motion films, also load
[onetake-motion.md](onetake-motion.md): it adds reference deconstruction,
concept rounds, rhythm-and-carry beat sheets, camera operation, and the staged
render and sound discipline those films need.

## Time the story, then the frames

- Write the beat sheet first (what the viewer learns at each moment), then map
  beats to frames. Frame math serves the story, not the reverse.
- Hold the frame on a finished idea long enough to read it; rushing cuts lose
  the message even when the motion is smooth.
- Enter fast, settle, hold, exit faster. Exits should clear the stage before the
  next idea enters.

## Compose with primitives

- Use `Sequence` for time placement, `interpolate` for linear mapping,
  `spring` for physical settle, and transitions for scene changes.
- Prefer one motion idea per element. Stacking scale, rotate, and slide on the
  same element usually reads as noise.
- Stagger related elements by small offsets to create flow; do not animate a
  whole group with one identical timing unless it is a single unit.
- Keep camera moves and element moves in separate layers so they can be tuned
  independently.

## Continuity

- Match positions across a cut when an object persists; a jump in position
  reads as a glitch.
- Keep easing consistent within a scene family; mixing easings arbitrarily
  makes the piece feel unsteady.
- Design seams deliberately: a hard cut, a match cut, or a continuous move,
  chosen per transition.

## Review pass

- Watch at 1x for feel and at 0.25x for errors: overlapping frames, popping,
  off-screen elements, text unreadable before it leaves.
- Check the first and last frame of every sequence for the handoff.
- Verify timing on the actual audio track when there is narration or music.
