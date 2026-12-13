---
name: raea-visual
description: Build, edit, check, and deliver video when RAEA is requested, already used by the project, or selected with visual-production. Teach RAEA frame-pure React/TypeScript, GPU 3D, word-timed footage, public-sourced music processed with ffmpeg, and public fonts under the presentation/video quality umbrella.
---

# RAEA Visual

RAEA (the Render Anything Engine) renders React/TypeScript compositions as
video on the GPU through Bevy. This skill teaches how to build, check, and
deliver a piece in RAEA: the project and workspace model, the frame-pure
composition rules, GPU 3D and 3D scenes, footage cut to words, beat-synced
cuts, music taken from public recordings and processed with ffmpeg, type set
in public fonts, local foley and instruments, and QA to a measured floor.

It is a specialist affiliate of the `visual-production` plugin. Narrative,
quality policy, and final delivery stay with `visual-production`; this skill
owns the RAEA engine's mechanics and production depth. When both are in play,
`visual-production` carries the brief and acceptance criteria and this skill
resolves how RAEA makes the piece. Start by loading the installed
`visual-production` skill at its advertised location and following its
production charter. It is a separate plugin, not a nested folder here. If it
is unavailable, report that both plugins must be installed for the combined
workflow; retain the brief and identify the missing umbrella review.

## Contract

- Use when: the user requests RAEA, the project already uses RAEA (`brief.ts` plus RAEA imports/configuration), or `visual-production` selects it for the brief. A `.tsx` file, Bevy task, or request for 3D alone does not establish that choice.
- Do not use when: the work belongs to another explicitly chosen engine, an HTML report, or a slide/document with no RAEA implementation. Route those through the umbrella's matching specialist.
- Owns: the RAEA workspace and project layout, frame-pure composition code, `useCurrentFrame` timing, 3D and scene rendering, footage cutting and word cues, sourcing and processing music, type in licensed public fonts, sound construction, and `raea check`/`raea render` QA.
- Inputs: the brief and its goals, brand kit and assets, footage and transcripts, the RAEA version, the target shape and platform, and any taste file the person maintains.
- Outputs: RAEA composition files, renders under `out/`, check reports, and a short evidence note naming the stills and export that were inspected.
- Compose with: load `visual-production` for narrative, story, and delivery policy; use its bundled slide/Remotion workflows when appropriate, and the installed `design` or `visual-assets` workflows for interfaces and real brand marks.
- Gates: frame-pure animation; clamped interpolation unless deliberately extrapolated; cues timed to words or a song map; music from a real public recording processed with ffmpeg, never generated; every face a public font, bundled and loaded, never the engine's default serif; `raea check` on the newest render and `raea check --at done` for the brief's goals; inspected stills and full export; a mix meeting the floor; umbrella acceptance criteria met.

## Modes

| Mode | Use when | Workflow | Output |
| :--- | :--- | :--- | :--- |
| `setup` | RAEA is not installed or a machine is new | Verify version, install, create or adopt a workspace and project | A ready workspace and project |
| `compose` | A new piece or scene must be built | Read context, plan in `brief.ts`, write frame-pure components, render stills, iterate | Composition files and reviewed stills |
| `edit` | Existing footage must be cut or retimed | Transcribe, cut to words, place cues, set trims | Cut composition and `words.json` |
| `3d` | GPU 3D, splats, or a 3D scene is needed | Choose 3D or Blender/Godot handoff, build parts, light, render | 3D scene and shot |
| `audio` | Music, foley, or narration must be built | Decide what each scene is heard as, source music from public recordings, process with ffmpeg, add foley, level, master | Mixed sound meeting the floor |
| `play` | A playable ad or game is the deliverable | Build state, input, and events on the game SDK | Playable artifact |
| `deliver` | A checked piece must ship | Render master/high, review export, return local artifacts and evidence to the umbrella | Deliverable and evidence |
| `review` | An existing RAEA piece needs a defect pass | Check, pull stills, list defects by severity, propose fixes | Ranked findings and patches |

## Workflow

1. Read the umbrella's charter and shared brief/storyboard, visual direction,
   output specifications, and acceptance criteria. Honor explicit RAEA choices
   and existing RAEA projects, including 2D/data video. When the engine is open,
   choose it with the umbrella before implementation.
2. Resolve the installed version and workspace/project first. Enter the project
   folder, run `raea context .`, and read the returned taste, brief, brand/look,
   floor, and mode guides. Read `raea guide craft` before composition edits.
   If context fails, report it and read the brief and taste files directly.
3. Choose the mode from the table. New work is `compose`; an existing render
   with defects is `review`; footage work is `edit`; and so on.
4. Build frame-pure. Derive every value from `useCurrentFrame()` and the frame
   rate, seed any held randomness from a stable index, and never rely on
   `useState`, `useEffect`, or wall-clock time to animate.
5. Render the moments that matter as stills, look at them together, fix what
   they show, and only then render the moving piece.
6. Run the checks against the newest render and the project's goals
   (`raea check out/piece.mp4`, then `raea check --at done`). Read
   `raea goal tasks` to reconcile the plan with completed work; listing tasks
   does not check the render or the brief's goals. Return
   source, export, stills/timestamps, check evidence, and unresolved defects to
   the umbrella for review against the shared brief before calling it done.

## Local execution

Call the installed `raea` executable directly from the intended project directory.
This plugin requires no MCP server or background service. In PowerShell, use
`Get-Command raea` to locate it, then `raea --version` to verify execution.
Use the project's directory as the working directory for every command; shell
directory changes belong in the same command as the `raea` invocation.

Use `raea context .`, `raea guide NAME`, `raea render`, `raea check`,
`raea goal tasks`, and `raea show` as documented by the installed CLI.
Check each command's exit code and report its actual failure before retrying.
If `raea` is missing from PATH but its installation is known, invoke that
executable by absolute path; do not reinstall a working engine to repair PATH.
If the engine fails, use `raea doctor` and `raea fix "ERROR TEXT"` for diagnosis
before changing the installation or project format.

When upgrading from 0.1.x, update the installed plugin and start a new Codex
session so the retired `raea-local` registration is unloaded. A stale MCP
startup error does not prevent direct CLI execution.

## Setup and version

Run `raea --version` before using the CLI. The bundled references are an upstream
snapshot whose skill declares `raea-tested-against: 0.1.0-rc1`; that is upstream
metadata, not an AzSkills execution test. When the installed version differs,
read `raea skill` and `raea help` for that installation before choosing APIs or
flags. Use the installed reference when it disagrees with the snapshot.

Installing this plugin supplies instructions and references, not the RAEA
engine. If the engine is missing and setup is in scope, use the official
installer for the host. On Windows, in PowerShell:

```powershell
irm https://raea.io/install.ps1 | iex
raea --version
```

For other platforms, follow RAEA's official installation instructions for that
host. The installer can also add upstream agent skills. Optional
`raea skills install --agent codex` adds upstream skills, hooks, and an MCP
server; use its help and the person's client configuration requirements before
changing those integrations. Do not run it merely to install this plugin.
Local rendering requires no optional cloud credentials.

## Codex local CLI hooks

When this plugin is enabled in local Codex, its bundled hooks call the installed
`raea hook codex` executable at `SessionStart`, `UserPromptSubmit`, and `Stop`.
The first two events deliver pending RAEA app notes; `Stop` runs RAEA's brief
goal check and can ask Codex to continue when goals fail. These hooks are
RAEA-owned lifecycle behavior, not a shell-command proxy or output compressor.
They require `raea` on the hook process's `PATH`, and Codex requires the user to
review and trust plugin hooks before execution.

The upstream hook also has a `PreToolUse` media-viewer redirect, but it only
applies when the RAEA Mac app is installed. The plugin does not enable that
platform-specific behavior. Do not run `raea skills install --agent codex`
alongside this plugin with its default hook installation: that would add a
second set of RAEA hooks to user Codex configuration. If upstream skills are
needed separately, use `--no-hooks --no-mcp` and keep the plugin as the sole
Codex hook source. Outside local Codex, run the relevant CLI checks explicitly.

## RAEA project and command facts

RAEA keeps a workspace of projects. A workspace is a git repo of projects under
`raea.root`; a project has `brief.ts`, composition/component and media/asset
folders, and `out/` (follow the installed version's layout). The
`brief.ts` is the root of intent: plan, goals, tasks, and rules live there, and
the floor and goal checks read it.

- `raea workspace --json` and `raea project --json` describe the current state;
  `raea workspace init NAME`, `raea workspace adopt DIR`, and
  `raea project new NAME --client CLIENT` create or attach them. Reuse the
  intended workspace and project; keep files there and identify it by
  `WORKSPACE/ID`, not a title that another project may share.
- Read the plan in `brief.ts` and keep its tasks current. Every RAEA composition,
  component, check, script, or story must be reached from `brief.ts` through an
  import or a named deliverable/goal/rule. Use `raea check --at done` to check
  the brief's goals and inspect its findings, including orphaned files and
  checks waiting for a render. An export-only check does not cover every goal.
- `raea context PROJECT` lists what to read before working: taste, brief, look,
  the floor, and the mode guides. `raea guide [NAME]` opens a craft guide
  (the floor, the modes, motion, music, typeset, layout); `raea guide bevy/NAME`
  opens one 3D guide at a time.
- `raea make component list|show|add` works components-first: search the library
  by use, read one in full, then copy it in and change it.
- `raea cut TAKE "line" ...` and `raea words FILE` produce `cuts.ts` and
  `words.json`; `raea song FILE` maps a track's beats, sections, and drops.
- `raea check` measures a composition or an exported video; `raea render`
  renders stills (`--at A,B`) or the whole piece (`--quality draft|high|master`).
  Confirm arguments in the [CLI reference](../../references/raea/reference/cli.md)
  or installed help. In 0.1.17, `raea check --at done` holds the project to its
  brief's goals; `raea goal check` is an old command name.

The core workflow is headless. Operations labeled HOST need the RAEA app;
PAGE needs its feed open. Do not make app/feed availability a requirement for
local rendering or treat a posted card as proof of an inspected export.

## Load specialized guidance

The bundled references below are a focused subset, not the whole upstream
library. Read `raea skill` for the installed guide map, then load only what the
task needs. `raea guide` lists craft guidance; `raea guide bevy` routes 3D and
`raea guide bevy/NAME` loads a specific 3D guide. For deeper footage, audio,
playable, or delivery work, follow the installed skill's corresponding guides
and supported help. Do not guess a file path in this plugin for unbundled guides
or invent SDK exports. If required guidance is unavailable, name that gap.

## Composition rules

These are the engine's invariants, not a house style. See
[motion](../../references/raea/motion.md) and the
[craft floor](../../references/raea/craft/floor.md) for the full set and examples.

- Frames, not seconds. `useCurrentFrame()` is measured from the nearest
  `Sequence`; convert seconds once with `Math.round(s * fps)`.
- Frame-pure. The renderer may ask for any frame in any order; derive
  everything from the frame number. `Math.random()` is reseeded each frame;
  anything that must hold still is seeded from an index with `random("name"+i)`.
- Clamp every `interpolate` with `{extrapolateLeft:"clamp",extrapolateRight:"clamp"}`
  unless you mean to extrapolate, and keep inputs strictly increasing.
- Settle with `Easing.out(Easing.cubic)`; do not reach for bounce or elastic by
  reflex.
- Cue on words, not guessed frames: `word("phrase")` and `useWords()` time
  cuts, moves, and captions to the transcript; cut to the song's map, never to
  a fixed tempo.
- Style from the brand kit, never a private hex palette; keep animated style
  properties present on every frame, and always set `fontFamily` to a public
  font you bundled (see Fonts below).
- Sound is part of the edit: decide what each scene is heard as, keep each
  sound in its own `Sequence`, level with `gainDb`, and master to the floor.
  Music comes from a public recording processed with ffmpeg, never from a
  model (see Music below).

## Music

A piece's music is a real recording from a public music source, processed with
ffmpeg before it goes in. Generated music is not music here, however it sounds:
it is the one thing the models on this machine are not for.

- **Find it.** Take a track from a public music source whose licence allows the
  piece: public domain, CC0, or CC-BY with its credit where the piece is shown.
  Never a non-commercial (NC), no-derivatives (ND), share-alike (SA) or
  "personal use" track. Record where each track came from (its page, its author,
  its licence) in the project, and keep its licence text beside the file.
- **Process it.** Never drop the download in as-is. Trim it to the cut, level
  it, fade its edges and match its loudness with ffmpeg before it reaches the
  composition: `raea media` runs the same operations natively (`raea media trim
  FILE --from S --to S -o OUT.mp4`, `raea media loudness FILE`, `raea media audio
  FILE -o OUT.wav`), and `raea ffmpeg ARGS` / `raea ffprobe ARGS` read the
  command lines written by reflex and run them as those verbs. Cut to the song's
  map (`raea song FILE`) so picture and music share their beats.
- **Never generate it.** Do not make a piece's music with SAO, TokenSynth,
  `raea gen music`, or notes written by hand in Tone.js or a synth. SAO and
  TokenSynth are for effects, foley and a missing timbre only; a bed from a
  model is the mistake this rule exists to stop.

## Fonts

Every face in a piece is a public font, bundled with the project and loaded so
it renders: open-source, unrestricted, low-restriction or attribution-only
first, never a proprietary or system-only face.

- **Choose a public face.** Prefer a font under SIL OFL, Apache-2.0, CC0 or the
  public domain; next, one whose only condition is attribution. Never a
  commercial, "free for personal use" or system-only face (Arial, Helvetica,
  SF, Segoe), and never a face whose licence forbids the piece's use. One face,
  two at most, each doing a job: contrast comes from size and weight, not from
  more fonts.
- **Bundle and credit it.** Keep the font file and its licence text in the
  project's media (`media/fonts/`), record its page, author and licence, and
  credit it where the licence asks. Declare it with `@font-face`, one rule per
  weight and style, in the brand css or a `<style>`, then load it with
  `loadFont` (`raea/text`) so it is measured in its own faces.
- **Set it on every text.** Always set `fontFamily`: the engine's default face
  is a serif, and it is never what a piece ships. Check the faces in a still,
  not in the code, because a missing file falls back silently. When the brand
  kit names a face that is not public, use the nearest public face, keep the
  brand's sizes, weights and hierarchy, and write the swap in DIRECTION.md in
  one line. `raea guide typeset` covers size, measure and reading time.

## RAEA versus Remotion

Honor the requested engine and existing project first. For an open choice,
RAEA is useful for GPU/Bevy 3D, splats, a scene lit and shot like
film, footage cut by spoken words, cuts synced to a song, local foley, or a
playable game or ad. Remotion (via `visual-production`'s
`remotion-production`) is useful when the piece is a
deterministic DOM/SVG/data video where React-on-the-web fidelity and a pure
data pipeline matter most. These are overlapping capabilities, not exclusive
categories. Bring an engine change back to the shared brief rather than
silently switching a requested RAEA implementation to Remotion.

## Handoffs

- `visual-production`: owns narrative, story, quality policy, and final
  delivery; this skill executes inside RAEA. Escalate taste and story calls
  here.
- `frontend-slides`: takes an HTML report or fixed-stage deck that is not a
  moving film.
- `remotion-production`: takes Remotion projects or video selected for its web
  pipeline; 2D/data content alone is not a reason to move a RAEA project.
- `ui-design` and `logo-generator`: provide interface systems and real brand
  marks; RAEA uses the real logo files and never redraws them.

## Quality gates

- Every animated value derives from the frame number; no animation depends on
  `useState`, `useEffect`, or timers.
- Every `interpolate` is clamped unless deliberately extrapolated.
- Cues are timed to words or the song map; names the voice says are on screen
  when it says them, spelled as the brief has them.
- Music is a real recording from a licensed public source, credited where its
  licence asks, and processed with ffmpeg; none of it is generated by SAO,
  TokenSynth, `raea gen music` or hand-written notes.
- Every face is a public font (SIL OFL, Apache-2.0, CC0 or public domain first,
  then attribution-only), bundled with its licence and credited where asked;
  none is the engine's default serif or an unlicensed system face.
- Text fits and stays out of platform safe zones; nothing flashes past three
  times a second; the mix is about -14 LUFS with true peak at or below -1 dBTP.
- `raea check` passes on the newest render and `raea check --at done` passes for the
  project; stills at the moments that matter and the full export were inspected.
- The umbrella's narrative, evidence, visual direction, and delivery criteria
  pass as well. Record blocked verification separately from passing checks.

## Output contract

Return the changed RAEA files (and `brief.ts` plan updates when you planned
there), the render paths under `out/`, the check result, and a short evidence
note: which stills you inspected, what the export was, and anything left open.
Name defects by file, line, and severity. Deliver local artifacts by default.
If the user authorizes posting/sharing externally, use the installed version's
delivery guidance and name the project/item it supersedes.

## References

- [CLI](../../references/raea/reference/cli.md): verbs, flags, and where they run.
- [SDK](../../references/raea/reference/sdk.md): the composition import surface.
- [Files](../../references/raea/reference/files.md): layout and media conventions.
- [Floor](../../references/raea/craft/floor.md): defects, refusals, and never-do rules.
- [Craft router](../../references/raea/craft/ROUTER.md): guidance to load for a note/task.
- [Rubric](../../references/raea/craft/rubric.md): quality evaluation.
- [Motion](../../references/raea/motion.md): composition rules and an example.
- [Components](../../references/raea/components.md): ready components and extension.
- [Provenance](../../THIRD_PARTY_NOTICES.md): pinned upstream snapshot and licensing.
