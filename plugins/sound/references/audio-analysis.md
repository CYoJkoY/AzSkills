# Audio Analysis

## Measure before delivery

Listen at normal speed, then measure the file. A mix can show a safe peak while a long tail, a buried transient, or a crowded frequency band still makes the action unclear.

Use `ffprobe` to confirm duration, stream layout, sample rate, and true-peak related metadata when available. Use `ffmpeg` filters to inspect silence, RMS or integrated loudness, and the energy around important events. Measure the whole file and short windows around the busiest and quietest sections.

Record at least:

| Measurement | Question it answers |
| --- | --- |
| Duration and tail | Does the effect end before the next cue or final frame? |
| Energy by window | Are hits louder than the motion leading to them? |
| Integrated LUFS | Is the finished program consistently delivered? |
| True peak | Will a codec create an intersample overload? |
| Band share | Which layer is occupying the low and mid registers? |
| Periodicity | Have repeated contacts become an unintended tone? |

## Loudness and headroom

Use approximately `-16 LUFS` integrated as a starting delivery target for this production style. Set a true-peak ceiling low enough that AAC remains below `-3 dBFS`; a starting point around `-3.5 dBTP` is safer than a ceiling at the sample peak, and lowering it toward `-4 dBTP` can help when the encoded check still crosses the limit.

Treat those numbers as gates, not as a substitute for listening. A bus can measure loud while its short transients disappear under music. Check the encoded file, because the codec can change the peak and the perceived balance.

## Inspect tails and energy

Use `ffmpeg` silence detection to find where a clip really ends, and inspect short-window level or loudness around each visual event. A whoosh with a long decay can mask a following click; a normalization pass can make room noise audible; several short impacts can sum into a louder event than their individual levels suggest.

Keep the strongest level at the visual landing or confirmation. Reduce the approach when the move and landing read equally loud. Preserve intentional silence after a hold rather than filling it with a barely audible loop.

## Check frequency shares

Split the audio into windows and compare energy below roughly 300 Hz with the midrange where clicks, speech, and material detail live. The exact crossover depends on the source, but the comparison should reveal whether a bass-heavy music bed and low SFX are competing for the same space.

If sub and low-mid energy dominates, remove or shorten the least important rumble first. Keep only the one low hit that gives the scene weight, high-pass the SFX bus when appropriate, and preserve the 300 Hz–8 kHz detail that lets the viewer recognize the action. Pitched runs with long tails often need shorter notes or a higher register.

## Detect lockstep repetition

Repeated, near-identical impacts at a regular interval can become a tone or a croak even when each contact sounds acceptable alone. Calculate a periodicity or autocorrelation warning for dense sections and compare it with what the ear hears.

Use the result to investigate, not to force a numeric target. Keep countable accents for contacts the viewer can follow; vary timing and source material for the rest, or turn the remainder into a quieter texture. Simply reducing the number of hits may leave the same periodic pulse if the survivors stay evenly spaced.

## Separate stems and make room

Write music, narration, SFX, and meaningful ambience to separate stems before final encoding. Compare their levels in the frequency band and time window where an effect occurs, not only by whole-file RMS or LUFS.

When a hit must read, duck music briefly at that cue and restore it after the transient. A short local reduction is easier to hear than lowering the whole music track for a dense second. Also use the music's own drop-outs as spaces for a visual event or a line of narration.

Recheck the densest and sparsest windows after ducking. If the back half sounds as though the music stopped, the reduction is too broad or too deep. If no contact survives the music in its own band, the mix still needs space even when the buses appear numerically balanced.

## Choose recorded or synthesized material

Prefer a recorded source when the cue depends on a recognizable material: paper, glass, metal, a heavy object, a room, or an action with complex irregular texture. A suitable recording carries partials, noise, and acoustic space that a simple tone or click will not reproduce.

Use synthesis when the effect must follow a code animation's exact velocity curve, when the cue is an abstract UI gesture, or when a deterministic family of short clicks and whooshes is more useful than searching for a sample. Synthesis should still have an attack, body, decay, and shared space; raw repeated tones quickly sound like a machine.

Before delivery, verify the final WAV and encoded video with `ffprobe`, inspect the stems and full mix with `ffmpeg` measurements, and listen through the transition points. Confirm duration, channel layout, loudness, true peak, tails, band balance, and the intelligibility of the important hits.

## Sources

- `shouzhuo-sfx` by Shouzhuo03 — MIT License. Supplies motion-linked synthesis, timing, mix, and output checks.
- `onetake` — PolyForm Noncommercial License 1.0.0. Supplies the recorded-source preference, loudness/headroom, band-share, stem, ducking, and periodicity principles distilled here.
