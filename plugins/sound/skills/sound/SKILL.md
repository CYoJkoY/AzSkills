---
name: sound
description: Design, source, synthesize, align, transcribe, and master audio for video and interactive work. Use for SFX on a motion timeline, Freesound sourcing with license filtering, voice design or cloning, narration, ASR with timestamps and speaker separation, and audio measurement before delivery.
---

# Sound

Produce audio that belongs to a picture. Match effects to real motion, keep
voices reproducible, keep transcripts aligned, and measure the mix before it
ships. This plugin is a standalone specialist attached to the
`visual-production` plugin: `visual-production` owns story, visual direction,
quality gates, and delivery; this skill owns the audio layers and their
evidence.

## Contract

- Use when: a task needs sound effects timed to motion, recorded-effect
  sourcing, synthesized or designed voice, narration from a script, speech
  transcription with timestamps, or an audio mix that must be measured and
  mastered.
- Do not use when: the job is purely visual, or the audio is incidental to a
  slide deck with no timing requirement.
- Owns: the SFX cue sheet, source and license records, voice manifests,
  transcript and alignment validation, loudness and true-peak measurement, and
  the final audio deliverable.
- Inputs: the picture or animation timeline, source code or exported video,
  script or reference audio, target duration, delivery format, and any existing
  music or narration.
- Outputs: rendered WAV stems or a mix, a cue sheet or manifest, the transcript
  and timestamps, measurement evidence, and source/license attribution.
- Compose with: `remotion-production` or `raea-visual` for the picture timeline;
  `visual-production` for the brief and delivery contract. Use `ui-design` when
  the audio accompanies interface motion.
- Gates: every cue is traceable to a real visual event or word time; the mix
  never clips; attribution exists for every non-CC0 source; transcripts have
  full, monotonic coverage.

## Modes

| Mode | Use when | Workflow | Output |
| :--- | :--- | :--- | :--- |
| `sfx` | Effects must follow a fixed animation timeline | Extract timing, easing, and velocity; score in layers; render and check ratios | WAV plus cue sheet |
| `library` | Recorded effects are needed | Search by source and action; read evidence; filter licenses; measure before choosing | Ranked candidates and downloads with attribution |
| `voice` | A voice must be designed, extracted, or cloned | Plan the voice, generate or clone, segment long text, register in the library | Voice sample or narration plus manifest |
| `asr` | Speech must become text with timestamps | Convert audio, segment on silence, transcribe, align, validate coverage | Transcript with one timestamp granularity |
| `mix` | Layers must be balanced and mastered | Measure loudness, peak, bands, and periodicity; duck, high-pass, limit | Mastered mix plus measurement report |

## Workflow

1. Establish the picture timeline. Read the composition, storyboard, or
   exported video and write down the events worth sounding, with absolute
   seconds. Recover exact timing from source constants rather than by eye.
2. Choose the source per cue: synthesize for precise, repeatable motion
   contact; a recorded library for real material; the voice pipeline for
   speech. Record the choice and its license.
3. Build the cue sheet or manifest. Each row names the time, the visual cause,
   the sound, the layer, gain, pan, and source.
4. Render or generate, then measure: engine ratios and warnings for synthesis,
   duration and tail for library picks, coverage and monotonicity for
   transcripts, loudness and true peak for the mix.
5. Fix at the source. Re-time the cue, re-pick the clip, re-segment the text, or
   lower the layer - do not paper over a mismatch with gain.
6. Deliver the audio, the sheet or manifest, the measurements, and the
   attribution beside the picture.

## Principles

- A sound belongs to a cause: a contact, a state change, a word. Decorative
  float gets silence.
- Layer rather than pile: a dark physical base carries most events, and a
  sparse bright layer confirms. Overusing the bright layer turns a score into
  noise.
- Align peaks, not starts, when the peak is what the eye sees - cut points,
  landings, and confirm frames.
- Keep one room and one material family per piece unless the concept changes
  rooms on purpose.
- Numbers come from the artifact: word times from the transcript, velocity from
  the sampled curve, loudness from the meter.
- Reproducibility is part of the deliverable: seeds, model names, segment
  splits, and source IDs live with the output.

## References

- [sfx-synthesis.md](../../references/sfx-synthesis.md) - timing and velocity extraction, layered scoring, peak alignment, ratio warnings, and mixing.
- [sfx-library.md](../../references/sfx-library.md) - Freesound search, evidence-based selection, license filtering, and measurement before download.
- [voice-production.md](../../references/voice-production.md) - voice design and cloning, long narration, emotion control, extraction, the voice library, ASR, and timestamp validation.
- [audio-analysis.md](../../references/audio-analysis.md) - loudness, true peak, band share, periodicity, stems, and delivery measurement.

## Provenance

This skill distills the methods of Shouzhuo SFX, lgwanai sound, and vibe-motion
sound, read at pinned commits. Only methodology was studied; the reference
prose is original to AzSkills. See `docs/THIRD_PARTY_NOTICES.md` for commits and
licenses.
