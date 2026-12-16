# SFX Synthesis

## Purpose

Use synthesized effects when the animation has a known, fixed timeline and the sound must follow the motion precisely. The input may be HTML/CSS, GSAP, Three.js, Canvas, Remotion, or an exported video.

The goal is a readable action score. A sound belongs to a visual change, a physical contact, or a meaningful state change; decorative motion can remain silent.

## Read the motion first

1. Find the composition's time unit and convert every delay, duration, label, and offset to absolute seconds.
2. Read the actual easing from CSS or the animation library. Preserve custom cubic Bezier values where the renderer can use them.
3. For damping, springs, camera paths, or other non-Bezier motion, sample the moving property over the action interval.
4. Calculate adjacent position changes, normalize the largest speed to one, and use that velocity curve to locate the visual fastest frame.
5. Use `ffprobe` on an exported video when source timing is uncertain:

```text
ffprobe -v error -show_entries format=duration -of csv=p=0 visual.mp4
```

Keep the action map derived from source constants or sampled output. Re-entering timings by eye makes later retiming drift away from the picture.

## Build two layers

Start with a dark, tactile base. Whooshes carry air and camera movement; clicks carry discrete contacts, card landings, and short physical triggers; type sounds carry text entry, return, and deletion. Together they should cover roughly 70–85% of audible actions.

Add a bright confirmation layer only at decisions the viewer needs to notice: a selected state, a locked focus, a toggle, or a final settle. Keep it to about 25–30% of actions at most, and do not place three or more of these bright accents in succession.

| Visual behavior | Base treatment | Timing cue |
| --- | --- | --- |
| Camera move, sweep, or transition | Whoosh with the visual direction | Follow the interval and fastest frame |
| Card, panel, or object landing | Click or soft click | Align the transient with appearance or contact |
| Text entering or being erased | Type rhythm | Reuse per-character times when available |
| Confirmed state or final lock | Sparse bright accent | Put the confirmation peak on the hold frame |

Do not score floating particles, idle breathing, or every item in a decorative stagger. A rest lets the next important transient read. Dense lists often work better with a few clicks that taper in level, followed by one confirming accent.

## Align peaks to the picture

For a whoosh or sweep, record its start, duration, and intended peak. If the movement has a measured velocity curve, use it instead of guessing an easing. For a cut, place the whoosh peak on the cut point and let its onset lead the edit when the motion needs an audible approach.

For a discrete sound, align the attack with the press, appearance, collision, or settle frame. A bright confirmation can begin slightly earlier so its short peak lands on the visual lock. Typing should use the real key times from the animation when those times exist.

Leave a small gap between unrelated events. If a quiet hold contains no visual change, do not fill it with a loop merely because the timeline is empty.

## Check engine balance

Read the renderer's cue sheet after every render. Check each action's requested time, resolved start, model peak, duration, gain, and status. Review the engine counts and warnings as a mix decision, not as a cosmetic report.

If bright confirmation effects dominate, change ordinary card entrances back to clicks or soft clicks. Avoid the retired `expand` meaning for general appearances. Heavy impacts, glass breaks, explosions, and long environmental beds need recorded or specialized material; do not force a UI click or whoosh to represent them.

## Render and mix

Render a stereo WAV whose total duration exactly matches the composition. The upstream synthesis workflow uses 48 kHz, 16-bit stereo output and writes a cue sheet beside the WAV. Keep both artifacts: the WAV is for listening and the cue sheet is the audit trail for timing and gains.

Use `ffprobe` to verify the final stream, duration, sample rate, channel count, and codec before merging it into video. Use `ffmpeg` for the final mix or video mux, and inspect the encoded result as well as the source WAV.

Keep narration, music, SFX, and ambience as separate conceptual buses. With narration, lower the SFX bus by roughly 6–10 dB from a visual-only starting mix, then tune the busiest moments by ear. Let hits remain intelligible by ducking music briefly around important transients rather than making the entire SFX bus loud.

Review the sparse and dense sections at normal speed. If every event is equally loud, reduce secondary actions and preserve the strongest hit at the visual landing. The best cue sheet is one that explains the score; the final decision is whether the motion and sound feel like one event.

## Sources

- `shouzhuo-sfx` by Shouzhuo03 — MIT License. This reference distills its motion extraction, two-layer balance, peak alignment, stereo WAV, and cue-sheet method.
