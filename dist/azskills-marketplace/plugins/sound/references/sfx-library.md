# SFX Library

## Start with a precise search

Use Freesound for recorded effects and search in English. Describe the source, action, character, and approximate duration rather than searching only for a broad category.

| Need | Search ingredients |
| --- | --- |
| Card entering | `short soft whoosh`, `light paper slide` |
| Interface contact | `soft button click`, `short mechanical click` |
| Object landing | `small wood knock`, `light plastic tap` |
| Material detail | `paper rub`, `glass tick`, `metal latch` |

Ask for preview URLs when a human needs to audition candidates. Search several relevance pages before ranking the results; a loose query can make a globally popular but unrelated sound look like the best match.

## Read the evidence

You may not be able to audition every result during selection, so treat the site's signals as evidence about fit, not as proof of quality.

- Prefer a popular clip that matches the cue, then report its download count.
- Give rating counts more weight than the average alone. A 4.4 average from hundreds of votes is stronger evidence than 4.9 from a handful.
- Read the uploader's description. Recording equipment, source material, processing, and capture conditions often tell you more than a title or tag.
- Reject a popular result when its description identifies the wrong source, such as a cinematic rumble for a short interface tap.
- Treat popularity and rating as filters. The actual duration, tail, energy, and fit still decide the choice.

## Filter the license

Record the license and creator with every selected sound.

| License | Use in a commercial project |
| --- | --- |
| CC0 | Usually usable without credit; keep the source record anyway |
| Attribution / BY | Usable when the required creator credit is included |
| Attribution-NonCommercial / BY-NC | Avoid for commercial work |
| Other or unclear terms | Do not ship until the terms are understood |

Apply the license filter during search when possible. A downloaded file is not a license record: preserve the Freesound identifier, title, uploader, license, and any required attribution in the project notes or delivery metadata.

## Measure before choosing

Do not trust the top result until its shape fits the edit. A result called “impact” may contain a long cinematic decay, while a supposedly short click may have a noisy tail that masks the next line of narration.

Check duration with `ffprobe`:

```text
ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 candidate.mp3
```

Use `ffmpeg` filters to inspect silence and overall level before importing a batch. For example, `silencedetect` reveals a long tail and `volumedetect` gives a quick level summary:

```text
ffmpeg -i candidate.mp3 -af silencedetect=noise=-45dB:d=0.05 -f null -
ffmpeg -i candidate.mp3 -af volumedetect -f null -
```

Compare the useful attack and decay with the visual cue. Trim or reject a file when its energy continues into the next event, its onset is too slow, or its level is so low that normalization would raise unwanted noise.

## Download in batches

Search first, review the IDs, and download the chosen IDs in one batch. Batched retrieval improves throughput when the service limits each connection. Keep the search results associated with the files so a later editor can identify the source without repeating the search.

Normalize file format and sample rate during the asset preparation stage, not while making the creative choice. Do not silently replace a selected sound with a different revision after the cue sheet is made; a different tail or transient changes the mix.

## Place with restraint

Recorded sounds are strongest when their material is visible: a contact, swipe, key, paper movement, or object landing. Match the transient to the visual contact and use level, trimming, and modest pan to place it in the scene.

Do not put a recorded clip on every decorative motion. For a repeated chain, keep the contacts the viewer can follow and vary or thin the rest. If many identical hits arrive at a fixed interval, they can read as a pitched buzz; loosen the timing or reduce the background grains.

## Sources

- `vibe-motion/sound` — license not stated in the supplied upstream repository files. This reference distills its Freesound search signals, English query practice, license filtering, metadata checks, batch retrieval, and attribution guidance.
