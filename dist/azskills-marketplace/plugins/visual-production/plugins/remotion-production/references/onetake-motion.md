# Short-Form Motion Film Reference

Load this reference for `remotion-production` `motion` and `video` modes when a
piece is a short product, launch, or UI motion film of roughly 10-60 seconds.
It distills a studied motion-film methodology into AzSkills practice. Remotion
stays the single time authority; nothing here replaces the composition graph or
adds a second render pipeline.

The governing idea: a short film is a **composition** in which every value is a
function of time, not a slideshow of finished screens. Rhythm decides whether it
feels alive; carry decides whether it is one film instead of many slides.

## 1. Deconstruct a reference in numbers first

Never start from the reference's vibe. Measure it and write down the targets:

- **Energy map** per second: when it moves and when it rests.
- **Cut times** and whether they cluster in bursts or sit on a metronome.
- **Stillness share**: the fraction of frames that are dead-still.
- **Motion line**: the median 80% settle time (t80) of moves, and whether fast
  moves are smeared (motion-blurred) or snapped.
- **Framing density**: how much of the frame is empty ground versus subject.

A film is held to the reference's own numbers when it exists to match one. A cut
that was 62% still against an 8.5% reference was returned as too slow even
though it felt calm.

## 2. Write three concepts before any beat sheet

A concept is one sentence about the *picture*, not the product. Produce three
that differ in their central idea, for example:

- one element transforms through everything (a dot becomes a caret, a list, a
  ring, a curve, the dot of the wordmark);
- one camera move through scale (start inside a caret, pull out to the page,
  dive into the work, emerge as the finished film);
- a chain reaction (each beat is the collision that starts the next);
- resolution (the same picture resolves as more of one unit appears);
- a before/after split that finally breaks;
- a state change in the material itself (heat cooling into a photo, ordered by
  the picture's own values).

For each, name the hook frame, what carries every boundary, what it rules out,
and its look. Present all three and let the user choose. Never default to the
previous film's story or look: the template's beats are one concept, not the
default.

## 3. Beat sheet: rhythm and carry together

Write each row as `t - beat - what moves - what is still - what carries into the
next beat`.

**Rhythm**

- Vary shot length by at least 4x (0.25 s words beside 2.5 s holds).
- Keep at least one stretch of near-silence in picture and sound.
- Tell one story, not a catalogue.
- Prefer small elements on a large ground; reserve full-frame for a purposeful hold.
- Never cut on a metronome; equal shot lengths read as slides however good each shot is.

**Carry**

At every section boundary, name the thing that survives and visibly moves or
scales into the next beat: the hand, the subject, a container that morphs into
the next scene, a stage that opens from the subject, a camera that pushes into a
card until it becomes the scene, a cast that folds into the lockup. If nothing
survives, it is a slide change regardless of rhythm. Cheap exceptions are a
burst of hard-cut hits and the end card.

## 4. Rebuild UI from screenshots instead of recording it

For feature demos, and especially for narrated or multilingual versions, take
reference screenshots or recordings from the user and rebuild the interface in
the composition:

- Put every string in one table.
- Drive state through a single pure `set(state)` function; no accumulated state.
- Keep the replica on the plane the camera can close in on at any zoom.
- Measure highlight boxes from layout rather than eyeballing them.
- Express local emphasis only as a glowing rounded rectangle or a colour block
  painting across words - never an underline, a bold/colour swap, a pill, or a
  sticker.

The content stays the product's real output. Footage from the real thing is
still right when only a live page can show it; record at the display size, with
the action marker, so the reaction frame is findable afterward.

## 5. Compose with moves from a library, not hand-rolled curves

- Keep everything a pure function of time: seeking to the same timestamp twice
  must give the same frame, or shutter sampling and re-renders break.
- Use named curve families (ease-out snaps around t80 0.23, springs, soft
  in-out) chosen by settle time, not one smootherstep everywhere. One soft
  S-curve on every move makes every move feel the same.
- One motion idea per element; stagger related elements instead of moving a
  group with identical timing unless it is a single unit.
- Pre-simulate anything that needs integration (springs that depend on history,
  soft bodies, magnetic pulls) once at a fixed rate from a fixed seed, then
  sample by index. Never call `Math.random()` on the render path.
- Write one transform per element per frame; keep camera keys and element keys
  on separate layers.

## 6. Operate the camera; do not keyframe it mechanically

A keyed camera is still a camera. Give it an operator's feel:

- Key the subject slightly ahead of the beat and follow on a smooth in-out.
- Key the landing point before a snap and whip to it on an expo curve.
- Add a slow two-sine float as a "hand", zero during holds.
- Add a small shake on landings, and draw a faint lattice when the ground is
  empty so the move reads.

Declare what must never leave the frame and keep it framed; a snap that loses the
subject is a defect even when nothing else notices. A camera that reframes on
every beat is a metronome; find this film's reason to move.

## 7. Render in stages

- Inspect stills or a contact sheet of chosen times before rendering.
- Render a 1080p, 30 fps draft for every review round.
- Render 4K60 only after the cut is accepted.
- Use a genuine shutter (average several seeks across the open shutter in linear
  light) for motion blur; CSS blur is not motion blur. Fast moves over roughly
  80 px/frame at 30 fps need it or they strobe into copies.
- Estimate long renders and tell the user before starting them.

## 8. Sound: a palette in one room, not one beep per event

- Lead with the track. If a reference has music, identify it; otherwise choose a
  royalty-free track and map the composition onto its grid.
- Score few moments, not every event: one track carries the film and one to
  three moments get their own sound (silence before a reveal, a riser into a
  drop, a signature hit).
- Prefer recorded sources over synthesized imitations for foley; a UI the hand
  drives keeps its clicks.
- Keep one material set and one room; convolution reverb on one bus, music
  ducked under the hits, mastered with a low ceiling so the encoded file stays
  under the true-peak limit.
- When the low end is the music's, high-pass the foley and keep a single sub.
- Identical hits in lockstep become an unintended tone; break the alignment and
  listen for it.

For sourcing, synthesis and mastering detail, pair this reference with the
`sound` plugin.

## 9. Verify before showing

Check, with numbers where possible:

- **Rhythm**: varied shot lengths, at least one rest, a burst if the reference has one.
- **Carry/continuity**: something survives each boundary; bare boundaries are comp edits, not re-renders.
- **Curves**: fast moves have shutter blur; settle times vary.
- **Framing**: declared in-frame subjects stay in frame.
- **Readability**: words that carry meaning get a readable moment, big and square enough, checked by measurement rather than by eye.
- **Sound**: nothing clips, there is a quiet stretch, and the mix is not muddy.

Watch at 1x for feel and at 0.25x for errors: popping, overlap, off-screen
elements, text that leaves before it can be read.

## Hard rules

- Never default to the template's story or the last film's look.
- A second language never forks the composition; one composition parameterized by language, checked pixel-identical for the source language.
- Never replace a beat; carry it.
- Never show a page as a small thumbnail expecting its motion to read.
- The cause must be visible; a page reacting to nothing is a screensaver.
- The move serves the information; when a word carries the meaning, the camera owes it a readable moment.
- No particles, confetti, or speck bursts, and no stock motion-graphics icon vocabulary (film strips, play buttons, gears, lightning bolts, coins).
- Everything is deterministic.

## Sources

Informed by feitangyuan/onetake at commit
`10ca725efa17697e31fd48394df0921b18509d97`, licensed PolyForm Noncommercial
1.0.0. Only methodology was studied; no upstream text, code, template, look,
font, or case asset is reproduced. See `docs/THIRD_PARTY_NOTICES.md`.
