# Motion Craft Reference

Load this reference for `ui-motion` `build`, `review`, and `audit` modes when
the motion needs concrete craft values. The canonical `ui-motion` contract owns
scope, gates, and output. This reference supplies the craft detail only.

## Duration and easing by role

| Role | Duration | Easing |
| --- | --- | --- |
| Micro feedback (press, toggle) | 80-140 ms | ease-out |
| Hover / state color | 120-160 ms | ease-out |
| Enter | 180-260 ms | ease-out |
| Exit | 120-180 ms | ease-in |
| Expand / collapse | 200-320 ms | ease-in-out |
| Shared-element / route | 250-400 ms | ease-in-out |

- Larger elements and longer distances may take slightly longer; small,
frequent interactions should stay fast.
- Exit faster than enter: removal should feel immediate.
- Gesture-driven motion tracks input with no duration; a spring settles it
  afterward.

## Springs

- Default to `bounce: 0` (critically damped) for interface motion. Overshoot
  only when the physical metaphor wants it (a thrown card, a toggle snap).
- Tune stiffness for how quickly the element should arrive, damping for how
  much it settles. Avoid very low damping that keeps wobbling near rest.
- Interruptible springs are the goal: animating from current velocity, not
  restarting from zero.

## What to animate

- Prefer transform and opacity; they do not trigger layout.
- Animate one thing at a time in a group; stagger children by a small offset
  rather than animating everything in parallel.
- Use motion to explain change: where something came from, where it went, what
  it became. Decorative motion is the first thing to cut.

## Performance

- Watch for layout thrash from animating width, height, top, or left.
- Long lists and repeated elements need budget: cap concurrent animations and
  drop decorative ones under load.
- Test on a mid-range device profile, not only a fast desktop.

## Accessibility

- Respect `prefers-reduced-motion`: provide a non-moving equivalent that still
  communicates the state change.
- Do not rely on motion alone to convey meaning; pair it with a persistent
  state.
- Avoid flashing and large-area motion that can trigger discomfort.

## Scroll-driven motion

- Scroll-linked progress should be frame-identical across sections; a seam
  that pops is worse than a slower effect.
- Seek video or frames by position, not by playback rate, when tying media to
  scroll.
- Keep mobile width chains separate; a desktop composition rarely maps 1:1 to a
  narrow viewport.
- Prime media on first interaction where the platform requires it (for example
  iOS), and encode at native resolution with a sensible keyframe interval so
  seeking stays responsive.
