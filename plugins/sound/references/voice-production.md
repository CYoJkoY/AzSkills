# Voice Production

## Plan the voice before generating it

Decide whether the project needs a newly designed voice, a cloned voice, a voice extracted from existing media, or a transcription. Keep the reference audio, prompt, model, segmentation settings, and output manifest together so a later revision can be reproduced.

## Design a voice

Use VoxCPM2 for a newly specified voice. Describe language, age range, gender, timbre, pace, pitch, and emotional character in plain language. Generate a sample, review its identity and intelligibility, and register the accepted result in the shared voice library.

Treat the description as a design brief rather than a promise of exact identity. Keep the original description with the generated sample; it is useful when making a second voice that belongs to the same project family.

## Clone a voice

Use IndexTTS-2 for zero-shot cloning from a clean reference recording or a voice-library entry. The reference should contain a stable speaker, clear speech, and little competing noise. This workflow is cloning plus new speech synthesis; it does not convert an existing utterance directly into another timbre.

For long narration, split by paragraphs, sentences, or natural phrase boundaries. Generate the segments in batches, preserve their order, insert controlled joining silence, and concatenate them into a final WAV. Keep a manifest of segment text and output order so a single bad sentence can be regenerated without rebuilding the whole script.

## Control emotion deliberately

The cloning workflow supports four emotional sources:

| Mode | Source of emotional direction |
| --- | --- |
| Default | Emotion inferred from the speaker reference |
| Reference audio | A separate recording supplies the delivery style |
| Vector | An eight-value vector describes happiness, anger, sadness, fear, disgust, melancholy, surprise, and calm |
| Text description | A natural-language instruction describes the delivery |

Use an explicit intensity value when the delivery must be repeatable. Keep the emotional instruction aligned with the scene; a strong emotion on every segment makes a long narration tiring and hides the moments that need emphasis.

## Extract a usable reference

For video or audio extraction, first make a working audio file with `ffmpeg`. Analyze RMS energy, zero-crossing rate, spectral centroid, and silence boundaries. Score sliding windows for steady speech, useful variation, tonal richness, quiet gaps, and clean boundaries.

Select a natural 20–30 second section when possible. Avoid applause, music, overlapping speakers, clipped words, and long reverberation. Normalize the saved reference and add it to the shared library with its source path and speaker description.

## Keep a shared voice library

Store generated voices and extracted references in one configurable library. Give each entry a stable name or ID and record its language, intended use, source, duration, and model assumptions. Library management should cover listing and deletion; synthesis jobs should refer to an entry rather than copying reference files into many project folders.

## Transcribe and align

Use ASR for speech-to-text, then forced alignment when word or character timing is needed. The default upstream path is FunASR Paraformer; Qwen3-ASR with Qwen3-ForcedAligner is an alternative engine. Long audio should be split at voice-activity, silence, or low-energy valleys rather than at arbitrary fixed durations.

Choose exactly one output granularity for a job:

| Granularity | Use |
| --- | --- |
| Character | Karaoke, word-by-word highlighting, or fine edit control |
| Sentence | Captions and ordinary narration cues |
| Paragraph | Chapters, summaries, or coarse scene timing |

Speaker separation is optional. Enable FunASR/CAM++ diarization only when speaker labels are required; it is not a prerequisite for ordinary transcription. Map speaker intervals onto the selected output granularity instead of emitting several competing timestamp sets.

## Validate coverage

An alignment is usable only when every requested text unit has one valid, positive-duration timestamp. Check that text and timestamps have equal coverage, times are monotonic, spans are ordered, and no segment crosses outside the source duration. Reject incomplete alignment and rerun the split or alignment pass; do not export a partial result that appears successful.

Review the generated audio and the timestamp file together. Narration, captions, and scene cues should all derive from the same normalized timebase so a later speed or segmentation change does not leave captions behind.

## Platform and model setup

The upstream implementation targets Apple Silicon and loads MLX models in process. VoxCPM2 uses `VoxCPM2-bf16`; Qwen uses local 8-bit ASR and forced-alignment models. IndexTTS-2 runs in its isolated runtime and is loaded from its configured model directory. FunASR models are obtained through ModelScope, while MLX models use the configured Hugging Face cache.

Keep model directories configurable and check that the selected engine, dependencies, and weights are present before a long job. Resample final cloned narration to the project's standard; the upstream workflow uses 24 kHz WAV output.

## Sources

- `lgwanai-sound` / `sound-skill` — MIT License. This reference distills its VoxCPM2 design, IndexTTS-2 cloning, emotional controls, extraction, shared library, ASR engines, granularity, diarization, and alignment validation.
