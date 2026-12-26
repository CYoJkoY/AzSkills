# Third-Party Skill and Asset Provenance

AzSkills includes Skills that were independently rewritten or synthesized after studying public third-party methodologies, plus a small set of reusable visual assets. These notices make provenance explicit without mechanically vendoring unrelated repositories.

## Codex context integrations

- [Headroom](https://github.com/headroomlabs-ai/headroom) (Apache-2.0) and [uv](https://github.com/astral-sh/uv) (MIT or Apache-2.0) are resolved at runtime, not redistributed. See the Headroom plugin NOTICE for versions and credit.

- [Context Mode](https://github.com/mksglu/context-mode) by Mert Koseoglu: its local runtime is distributed under Elastic License 2.0. AzSkills modifies the Codex integration, not the upstream runtime. `NOTICE.md`, `upstream/LICENSE`, and the pinned snapshot accompany the standalone package.
- [TokenEconomizer](https://github.com/microsoft/TokenEconomizer): its Python core is distributed under the upstream MIT license included as `upstream/LICENSE`. AzSkills provides its own launcher and constrained Codex profile.
- [RTK](https://github.com/rtk-ai/rtk): the upstream CLI is an external dependency, not distributed by AzSkills. The AzSkills package provides an independently written skill and tracks the upstream Codex contract's revision.

## Brotato Mod Dev

The plugin uses the official Brotato icon with an AzSkills `Dev` badge and
documents the pinned NewContentLoader integration without redistributing its
source. `plugins/brotato-mod-dev/THIRD_PARTY_NOTICES.md` carries the packaged
asset attribution and upstream credit.

## PPT methodology studies

The independently authored `plugins/ppt/` contracts synthesize eight repositories
inspected on December 17, 2026. Pinned revisions, practice-by-practice adoption,
and rejected defaults are recorded in
[source-practices.md](../plugins/ppt/references/source-practices.md).

- [MoSwwzc/evidence-slides](https://github.com/MoSwwzc/evidence-slides): no license grant found in the inspected snapshot.
- [Gabberflast/academic-pptx-skill](https://github.com/Gabberflast/academic-pptx-skill): root MIT license; skill frontmatter also states proprietary terms, so the snapshot has conflicting license signals.
- [M1n-n9/academic-ppt-master](https://github.com/M1n-n9/academic-ppt-master): root MIT license.
- [MicDZ/paper-presentation-slides-skill](https://github.com/MicDZ/paper-presentation-slides-skill): root MIT license.
- [fangyuanopus/literature-report-ppt-builder](https://github.com/fangyuanopus/literature-report-ppt-builder): root MIT license.
- [MohamedBayan/scientific-poster-skill](https://github.com/MohamedBayan/scientific-poster-skill): no license grant found in the inspected snapshot.
- [jexinstar/research-presentation](https://github.com/jexinstar/research-presentation): no license grant found in the inspected snapshot.
- [zouchenzhen/thesis-defense-pptx-skill](https://github.com/zouchenzhen/thesis-defense-pptx-skill): root Apache-2.0 license.

Only public methodology was studied. No upstream prompt prose, scripts,
templates, example decks, fonts, figures, or other assets are distributed with
the PPT plugin. Its prose and icon are original AzSkills work. The plugin does
not imply affiliation, upstream endorsement, or permission to reuse figures
from user-supplied papers.

## GPT with Taste

The Codex plugin includes GPT with Taste's Main, Sub, and Independent recipes, its three steering prompts, and adapted Codex hook routing from https://github.com/NB-Corp/gpt-with-taste. Copyright (c) NB-Corp. These files are distributed under the upstream MIT License in `plugins/codex-plugin/taste/LICENSE`. The hook integration is adapted for AzSkills packaging and automatic Codex lifecycle events; the upstream installer and unrelated client adapters are not included.

## Godot 3.6 API snapshot

`plugins/godot-dev/references/godot-3x/api-3.6.json` contains extracted class, method,
property, signal, constant, project-setting, and GDScript built-in function
names from Godot Engine `3.6-stable`. The source is available at
https://github.com/godotengine/godot/tree/3.6-stable and
https://github.com/godotengine/godot/blob/3.6-stable/modules/gdscript/gdscript_functions.cpp.
Godot Engine is distributed under the MIT License. The snapshot is used as
reference data only and does not include the Godot engine binary or source.

## Godot 4.8 API snapshot

`plugins/godot-dev/references/godot-4x/api-4.8.json` contains extracted class,
method, property, signal, and constant names plus GDScript keyword,
annotation, built-in type, and built-in function names from Godot Engine
`4.8-stable` (commit `6b1d9928daae3867beddb1110a99468b4b09cf34`). The source
is available at
https://github.com/godotengine/godot/tree/4.8-stable/doc/classes and
https://github.com/godotengine/godot/tree/4.8-stable/modules/gdscript.
Godot Engine is distributed under the MIT License. The snapshot is used as
reference data only and does not include the Godot engine binary or source.

## Workbench design references

The repository's interface contract (`docs/DESIGN.md` and `plugins/design-system/`) was informed by two publicly documented products:

- **VSCodium / VS Code** — layout regions, navigation and search conventions, list density, and the keyboard model. AzSkills adopts the structural model only; no product icons, themes, screenshots, or source code are copied.
- **BioRender** (https://www.biorender.com, https://app.biorender.com) — spacing discipline, semantic colour layering with explicit interaction states, icon grouping conventions, and per-scenario adaptation between a marketing surface and a dense product UI. AzSkills treats these as structural evidence, then maps them onto its own accent, type stack, radii, and workbench layout.

AzSkills is not affiliated with or endorsed by either project. Values were read from publicly served stylesheets and observed interface behaviour at the time of review. Third-party colour aggregators disagree with the target stylesheet on BioRender's primary blue (`#2571B7` and `#0373DF` both appear); those readings are marked **unconfirmed** in `docs/DESIGN.md` and are not used as tokens. No BioRender artwork, icon library, illustration, template, or copy is included in this repository.

### Cobalt Kit distillation

The opt-in `cobalt-kit` preset in `plugins/style-presets/` distills the same BioRender observations into a reusable AzSkills style: bright cobalt primary, one violet secondary, a cool white canvas, a 4px rhythm, pill controls, and flat depth. Every colour, type, geometry, and component value is an AzSkills choice.

No BioRender palette value, logo, icon library, illustration, template, screenshot, or stylesheet is reproduced. The aggregator readings above are recorded as `unresolved` in `plugins/style-presets/references/cobalt-kit.md` and are not used. BioRender is a trademark of its owner; the preset is not affiliated with or endorsed by that product.

## SciPrism SVG workflow

The `scientific-figures` module is informed by the semantic, editable SVG
reconstruction workflow at https://github.com/hejin145/sciprism-svg, inspected
at commit `5b7fa57d5f8d7c517b52f1b97b449cb0c38a989e` on November 17, 2026.
That snapshot contains prompt instructions and agent metadata, with no license
file or license grant found. AzSkills does not vendor that prompt text, its
branding, contact links, or assets. The module instructions, declarative scene
schema, vector renderer, checker, and tests here are independently authored.
The `sciprism-svg` name is a routing alias identifying the source workflow;
it does not imply affiliation or endorsement.

## Unified `logo-generator`

Informed by:

- https://github.com/op7418/logo-generator-skill
- https://github.com/SanbaoAI/logo-generator-skill
- https://github.com/fucha1122/minimalist-bw-logo-skill
- https://github.com/nextlevelbuilder/ui-ux-pro-max-skill

These public workflows overlap around logo ideation, prompt construction, SVG production, minimalist exploration, colorway exploration, brand-system boards, showcase presentation, and design-quality review. AzSkills therefore uses one unified `logo-generator` Skill.

No upstream example asset library or repository-specific implementation is included.

## `ui-design` and shared design intelligence

The frontend design layer is independently synthesized from public methodologies including:

- Anthropic `frontend-design`: https://github.com/anthropics/skills/tree/main/skills/frontend-design
- NextLevelBuilder `ui-ux-pro-max`: https://github.com/nextlevelbuilder/ui-ux-pro-max-skill
- `better-web-ui`: https://github.com/aladicf/better-web-ui
- `frontend-designer-skill`: https://github.com/kozz36/frontend-designer-skill
- UI Skills frontend catalog: https://www.ui-skills.com/skills/frontend
- UI Skills public methodology catalog: https://www.ui-skills.com/skills
- `ui-aesthetics-skill`: https://github.com/kasonye/ui-aesthetics-skill

The former `ui-aesthetics` entry is now the visual-critique reference inside `ui-design`. It keeps the upstream project's public concepts: explicit aesthetic thesis, composition-before-decoration, anti-generic review, component precision, state/motion discipline, depth/lighting restraint, and rendered-output self-critique. AzSkills rewrites these concepts into its own contract instead of replacing `ui-design`.

The broader synthesis informed:

- context-first visual direction and explicit aesthetic thesis
- anti-generic / anti-AI-slop design review
- design-system-first workflow
- stack-aware implementation instead of hardcoded framework assumptions
- design-system persistence and master/override thinking
- typography, semantic color, spacing, density, and component hierarchy
- modern CSS architecture and component-driven responsiveness
- accessibility and interaction hardening
- motion systems, reduced-motion handling, and performance-aware animation
- internationalization, RTL, and text-expansion resilience
- edge-case hardening and rendered visual QA

AzSkills does not copy the upstream `ui-aesthetics-skill` repository's platform wrappers, assets, generated examples, scripts, or repository-specific reference corpus.

### Semantic icon morphing integration

The frontend motion layer also incorporates implementation guidance informed by:

- `morphicons`: https://github.com/guillermolg00/morphicons
- morphicons playground: https://www.morphicons.com

`morphicons` is treated as an implementation reference rather than a vendored dependency. Its public project demonstrates framework-neutral, stroke-based SVG icon morphing with a DOM-free core, spring-driven motion, interruptible transitions, controlled progress, and framework bindings. AzSkills keeps icon semantics with `ui-design` and motion construction with `ui-motion`; the detailed integration guidance is in [`plugins/ui-motion/references/icon-morphing.md`](../plugins/ui-motion/references/icon-morphing.md).

The integration preserves AzSkills-specific priorities: existing icon systems take precedence, morphing is used only when semantic continuity justifies it, reduced-motion preferences remain authoritative, icon state must remain accessible without animation, and no animation library is introduced solely for visual novelty.

The upstream repository declares the MIT License. AzSkills does not copy its source code, icon data, generated outputs, or repository-specific implementation into the project.

AzSkills intentionally does not import or reproduce external searchable databases, generated outputs, repository-specific scripts, private and internal material, or large upstream skill packages. The implementation is maintained as original AzSkills text in [`skills/modules/ui-design.md`](../skills/modules/ui-design.md), [`plugins/ui-design/references/aesthetics.md`](../plugins/ui-design/references/aesthetics.md), and [`docs/design-intelligence.md`](design-intelligence.md).

One caution from current public discussion is preserved in AzSkills' architecture: external tooling may ship much more data than an agent actually reads, and some combined modes can silently ignore options. AzSkills therefore prioritizes a compact contract with explicit trigger conditions and verification requirements over a large passive data bundle. See the public discussion around UI/UX Pro Max issue #484 for an example of this class of integration risk: https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/issues/484

## `ui-motion` modes

The motion integration is informed by the public `emilkowalski/skills` repository, specifically the animation/design methodology current at the reviewed snapshot:

- repository: https://github.com/emilkowalski/skills
- reviewed source commit: `85e8e2363b713506e1d5b6e07a0eb2da66be1bc3`
- relevant public areas: `emil-design-eng`, `animate`, `review-animations`, `improve-animations`, `find-animation-opportunities`, and `animation-vocabulary`

AzSkills does not vendor the upstream `skills/` tree or copy its repository-specific wrappers, examples, provider integrations, or implementation files. Transferable principles are rewritten into AzSkills-native contracts:

- `ui-motion` owns construction, read-only review, audit and opportunity discovery, pattern selection, and SVG animation;
- `plugins/ui-motion/references/` supplies progressive-disclosure values and terminology;
- `docs/design-intelligence.md` supplies no motion rules and routes motion work to `ui-motion`;
- `ui-design` remains the executable authority for the static interface;
- `ui-design` refine and review modes own visual judgment.

The source methodology's framework-specific and provider-specific assumptions are deliberately not made universal. Motion libraries remain optional and project-selected; existing product motion tokens and architecture take precedence.

The upstream repository is MIT licensed. This provenance record documents methodology use; it does not grant permission to copy unrelated source, assets, examples, or generated material.

## Rare UI-inspired interaction craft

The `ui-motion` pattern mode studies public interaction patterns and the component gallery published by:

- Source repository: https://github.com/swamimalode07/rare-ui
- Public component gallery: https://rareui.com/components
- Upstream license: https://github.com/swamimalode07/rare-ui/blob/main/LICENSE

Rare UI's current license identifies itself as MIT + Commons Clause + Attribution. AzSkills credits Rare UI as a design reference and independently describes pattern families, decision rules, and native implementation guidance. This addition does not include Rare UI component source, registry payloads, screenshots, logos, other assets, or copied documentation. It does not purport to authorize redistribution or porting of the components themselves; any proposal to include component material must be reviewed against the upstream license at that time.

## docs/DESIGN.md integration

AzSkills' design-system Skill is informed by public references from:

- Google Labs design.md: https://github.com/google-labs-code/design.md
- HU-UH awesome-design-md: https://github.com/HU-UH/awesome-design-md
- VoltAgent awesome-design-md: https://github.com/VoltAgent/awesome-design-md

Google's specification contributes the token + Markdown rationale model, token references, and canonical section ordering. HU-UH contributes an extended analysis-oriented nine-section vocabulary and preview pairing. VoltAgent contributes extended per-brand analysis with token-bearing examples.

AzSkills does not vendor these collections or copy their complete docs/DESIGN.md files/preview assets. The adapter is original AzSkills text and normalizes evidence into Primitive → Semantic → Component → State.

## `readme-craft`

Informed by:

- https://github.com/oil-oil/beautify-github-readme
- https://github.com/zhangyu1818/appicon-forge
- https://github.com/Nieobie/game-icon-pack
- https://github.com/anthropics/skills/tree/main/skills/frontend-design
- https://github.com/aladicf/better-web-ui
- https://github.com/nextlevelbuilder/ui-ux-pro-max-skill
- https://www.ui-skills.com/skills

The AzSkills version integrates README-specific methodology with a project-native visual system, semantic icon selection, adaptive support CTAs, GitHub-safe SVG production, realistic render-size testing, explicit source/deployment/download/support link semantics, evidence-first writing, mandatory light/dark theme verification, and preservation of canonical sponsorship/support destinations.

The README workflow treats support/funding as information architecture rather than optional decoration: when a canonical support destination exists, a whole README redesign must preserve and surface it instead of silently dropping it.

`appicon-forge` is used as a generation/customization reference for project-specific icons and compact identity assets. When its generated icons use Iconify, fonts, images, or other third-party inputs, their individual rights must be checked separately.

`game-icon-pack` is a permitted reusable icon source when a matching semantic icon exists. Its repository metadata declares `CC0-1.0`. Readme-craft requires semantic discovery and context matching rather than maintaining a fixed subset of icons.

The AzSkills README also contains locally authored project-specific semantic icons under `docs/assets/readme/icons/`. These are original local assets and do not require attribution to `game-icon-pack`.

The integrated README reference remains [`plugins/readme-craft/references/beautify-github-readme.md`](../plugins/readme-craft/references/beautify-github-readme.md). Upstream example assets and repository-specific implementations are not mechanically vendored.

## `steam-mod-page`

Informed by public Steam documentation and public community formatting references:

- https://steamcommunity.com/comment/ForumTopic/formattinghelp
- https://partner.steamgames.com/doc/features/workshop/implementation
- https://partner.steamgames.com/doc/features/workshop
- https://steamcommunity.com/sharedfiles/filedetails/?id=2807121939
- https://steamcommunity.com/sharedfiles/filedetails/?id=812684948

These references cover Steam's documented text formatting vocabulary, Workshop description handling, documentation expectations, image embedding, and known surface-specific parsing caveats.

The AzSkills version independently rewrites those practices into a conservative workflow centered on:

- Steam-BBCode-only final output;
- explicit rejection of Markdown leakage;
- separate Chinese and English deliverables;
- documentation-first placement for developer-oriented Mods;
- factual compatibility and dependency handling;
- verified link and image destinations;
- preserved sponsorship/support information when the Mod provides a real support destination;
- final syntax and content linting.

AzSkills does not copy Steam Community Guide text verbatim.

## `logo-generator` character mode

Informed by:

- https://github.com/s1dashu/ip-as-logo-skill

The AzSkills version retains the useful concepts of extreme simplification, semantic color budgeting, strong silhouette design, small-size recognition, and character-led IP direction while rewriting the workflow for AzSkills' modular conventions.

## `photo-abstract-editorial`

Informed by:

- https://github.com/ZzzLc0405/photo-abstract-editorial

The AzSkills version independently expresses the core workflow of preserving a source photograph while deriving a restrained abstract editorial panel from observed spatial, tonal, and color relationships.

## Loader technique provenance

`plugins/style-presets/assets/loaders.css` supplies eight loading primitives as part of the `style-presets` module. The techniques - conic-gradient rings, stroke-dash arcs, staggered dot pulses, bar waves, sweep highlights, squish morphs, orbit dots, and conic progress meters - are common pure-CSS constructions shown across public loader galleries, including css-loaders.com by Temani Afif (https://css-loaders.com).

No stylesheet, example, or snippet from that site is reproduced. The gallery's licence is not documented publicly, so it was treated as technique inspiration only. Every variant here is written against AzSkills `--sp-*` tokens with its own geometry, timing, status semantics, and reduced-motion pose.

## Licensing note

The integrated Skills are original AzSkills text written from observed public methodologies. They are not presented as verbatim copies of upstream repositories.

For third-party assets that are actually copied into AzSkills, the applicable upstream license is recorded above. Tool/project licenses do not automatically grant rights to third-party materials selected or generated through those tools.

## resume-evidence-workflow

Source repository: https://github.com/Elowwwen/resume-evidence-workflow

Reviewed source commit: `e2175dc3217c9d09e2af41a113182ef148d86a5a`

The upstream workflow is MIT licensed with the notice "Copyright (c) 2026 Resume Evidence Workflow contributors". The upstream license text is included at `plugins/resume-evidence-workflow/LICENSE`.

AzSkills carries the upstream behavior test forward unchanged, adapts the HTML
template, and rewrites the rest:

| Upstream path | Treatment in AzSkills |
| :--- | :--- |
| `assets/editable-resume-base.html` | Adapted as `plugins/resume-evidence-workflow/assets/editable-resume-base.html`. The editing, copy, fitting, and print logic is preserved; the editor chrome uses AzSkills semantic token roles, grouped controls, and explicit focus, pressed, and disabled states. Resume paper styles are unchanged. |
| `tests/copy-description.test.cjs` | Ported to `plugins/resume-evidence-workflow/tests/copy-description.test.ts`; the module syntax and type annotations changed, and the port adds assertions plus guards for the same behaviours the original exercised. |
| `SKILL.md` and `references/` | Rewritten as one canonical contract with reference modules, modes, gates, and an output contract that match the AzSkills Skill system. |
| `README.md`, `agents/openai.yaml`, and the support images | Not carried over. The upstream README is a standalone project page, the agent manifest is runtime-specific, and the donation QR images and promotional calls to action are excluded. |

The upstream material supplied the evidence-bank method, the selective career deep dive, the reusable base-resume workspace, the requirement-to-evidence mapping, the visible alignment review, and the editable HTML behavior. AzSkills rewrote these into a mode-based contract, moved long procedures into references, added shared-rule precedence, review-mode boundaries, and explicit gates against invented claims. The editor chrome adaptation follows the repository UI contract; it changes no resume paper style and adds no runtime dependency.

No upstream donation image, promotional text, or external payment destination appears in the integrated Skill.


## remotion-production

The Remotion production workflow is an original AzSkills synthesis informed by the public Remotion documentation and project materials:

- https://www.remotion.dev/docs
- https://github.com/remotion-dev/remotion
- https://github.com/remotion-dev/skills

The review covered current public guidance around composition, frame-driven timing, calculateMetadata(), media, rendering APIs, Three.js, GSAP, Lottie, and Rive integrations. AzSkills does not vendor the Remotion documentation, the upstream Remotion repository, example assets, or the upstream Remotion Skill.

The resulting contract deliberately adds AzSkills-specific behavior: explicit engine responsibility boundaries, deterministic timing rules, progressive-disclosure references, AI production workflow, cross-Skill routing, rendering QA, asset provenance, and performance gates.

## scriptcat-mod-dev

The `scriptcat-mod-dev` plugin at `plugins/scriptcat-mod-dev/` packages one Skill from
the ScriptCat project, licensed GPL-3.0 with the license text at
`plugins/scriptcat-mod-dev/LICENSES/GPL-3.0.txt`:

- The `scriptcat-userscript` Skill and development-loop test helpers from
  https://github.com/scriptscat/scriptcat/tree/main/skills/scriptcat-userscript,
  inspected at commit `28d6b0d2e537a092698982b0a4e5529d2e6f0df5`.

AzSkills carries the Skill prose, reference guides, and test helpers only. It
does not bundle the ScriptCat browser extension, daemon, installer, or any
upstream source code. ScriptCat is a project of ScriptCat
(https://github.com/scriptscat); this plugin is not affiliated with or endorsed
by the upstream project.

## Windhawk mod development

The `windhawk-mod-dev` standalone plugin is informed by Windhawk's public documentation and
modding wiki, in particular the "Creating a new mod" guide at
https://github.com/ramensoftware/windhawk/wiki/creating-a-new-mod, along with
the mod lifetime, debugging, and development-tips pages of the same wiki.
Windhawk is developed by Ramen Software (https://windhawk.net).

AzSkills rewrites those practices into an original contract and reference set
(`plugins/windhawk-mod-dev/skills/windhawk-mod-dev/SKILL.md` and
`plugins/windhawk-mod-dev/references/`). No Windhawk source code, compiler, engine, or
wiki text is vendored. The module documents the `// ==WindhawkMod==` and
`// ==WindhawkModSettings==` blocks, the `Wh_Mod*` callbacks, and the `Wh_` API
surface as public interface facts only. Windhawk is a trademark of its owner;
this module is not affiliated with or endorsed by it.

## Julia development

The `julia-dev` standalone plugin is original AzSkills prose and scripts. It was
informed by public Julia language, Pkg, BenchmarkTools, and JuliaFormatter
documentation, but it does not vendor their text, source, or packages. Julia is
a trademark of its respective owner; this plugin is not affiliated with or
endorsed by the Julia project.

## RAEA Visual

The `raea-visual` specialist vendors a selected RAEA skill reference snapshot
from https://github.com/shinyobjectz/raea-skills, commit
`6c71231e9728a2abc2ef3c896990834d4c9a4f19` (2026-12-03), under Apache-2.0.
Its original craft NOTICE and a copy of the license ship with the plugin.
See `plugins/raea-visual/THIRD_PARTY_NOTICES.md` for the source path mapping,
icon hash, version metadata, and scope. The AzSkills skill and umbrella handoff
are original integration work; the RAEA application itself is not bundled.

## Zig development

The `zig-dev` standalone plugin contains original AzSkills guidance and examples
targeting Zig 0.17.1. It links official Zig documentation and secondary community
references without vendoring their prose or the compiler. Its adapted icon has
a separate CC BY-SA 4.0 license; see `plugins/zig-dev/THIRD_PARTY_NOTICES.md`.

## Plugin icons

The six standalone plugin icons share one original AzSkills treatment: the
upstream software or language mark is placed at near-full bleed on a transparent
512 px canvas and finished with a cream `Dev` or `Vis` capsule badge. Zig's badge
is at the lower left; the other badges are at the lower right.
The badge, its shadow, and the transparent composition are AzSkills work; the
marks themselves remain the property of their owners and are used only to
identify the software each plugin supports.

- **Godot** (`plugins/godot-dev/assets/godot-3-dev.png`): the official Godot icon from
  the Godot press kit at https://godotengine.org/assets/press, licensed under
  Creative Commons Attribution 4.0 International (CC BY 4.0). It identifies the
  merged `godot-dev` plugin, which covers both engine generations.
- **Windhawk** (`plugins/windhawk-mod-dev/assets/windhawk-mod-dev.png`): the
  official Windhawk main icon from
  https://github.com/ramensoftware/windhawk/blob/main/src/windhawk-core/ui/icons/main-icon-no-background.svg,
  licensed under GNU General Public License v3.0. The mark is white (`#FFFFFF`),
  with the existing `Dev` badge and transparent canvas preserved.
- **ScriptCat** (`plugins/scriptcat-mod-dev/assets/scriptcat-icon.png`): the
  official ScriptCat logo published in the ScriptCat documentation repository at
  https://github.com/scriptscat/docs.scriptcat.org/blob/main/static/img/logo.png
  (MIT); ScriptCat itself is distributed under GPL-3.0. The 128 px source is
  vector-traced so the mark scales cleanly. ScriptCat is a trademark of its
  respective owner; this plugin is not affiliated with or endorsed by the
  ScriptCat project.
- **Julia** (`plugins/julia-dev/assets/julia-dev.png`): the official Julia
  three-dot mark from
  https://github.com/JuliaLang/julia/blob/master/contrib/julia.svg, part of the
  MIT-licensed Julia repository. Julia is a trademark of its respective owner;
  this plugin is not affiliated with or endorsed by the Julia project.
- **Zig** (`plugins/zig-dev/assets/zig-dev.png` and its SVG source): the official
  Zig logomark from https://github.com/ziglang/logo/blob/master/zig-mark.svg,
  scaled and overlaid with a bottom-left `Dev` capsule. The adapted icons remain
  CC BY-SA 4.0; attribution, license link, and modifications are recorded in
  `plugins/zig-dev/THIRD_PARTY_NOTICES.md`. No Zig endorsement is implied.
- **RAEA** (`plugins/raea-visual/assets/raea-visual.png`): the application mark
  published at
  https://github.com/shinyobjectz/raea-skills/blob/6c71231e9728a2abc2ef3c896990834d4c9a4f19/skills/icon.png
  in the Apache-2.0-licensed skill repository. AzSkills adds a `Vis` badge;
  the surrounding canvas stays transparent. Trademark rights remain with the
  mark's owner; this plugin is not affiliated with or endorsed by RAEA.

## Ten upstream skill repositories (December 2026)

Ten public skill repositories were studied for the December 2026 integration
round. Each was read at a pinned commit; none is mechanically vendored. Their
concepts were split, merged, and rewritten into the existing AzSkills modules,
references, and hooks described in the table.

| Repository | Pinned commit | License | Where the material landed |
| :--- | :--- | :--- | :--- |
| https://github.com/google-labs-code/stitch-skills | `7a82e1be1659aa5c1f3d99fdb5b4b34f4664e71a` | Apache-2.0 | `design-system` DESIGN.md authoring, `frontend-slides`, `remotion-production` motion composition, `ui-design` craft and art direction. |
| https://github.com/JCodesMore/ai-website-cloner-template | `14085f8ba2a15b5e7f509c78dfc4017dbbfced6d` | MIT | `ui-design` craft details: observe before building, extract the rule not the sample, rebuild rather than screenshot. |
| https://github.com/tt-a1i/archify | `ab5b2bc1db94ae3a49763f81b049f79a75f7298a` | Apache-2.0 | `diagrams`: native authoring types, finalize loop, and receipt semantics. |
| https://github.com/cathrynlavery/diagram-design | `650f6f83ce6c3047c8823f8ea0e4aec343c28dd8` | MIT | `diagrams`: editorial craft, complexity budget, connector geometry, and anti-patterns. |
| https://github.com/zarazhangrui/frontend-slides | `9906a34d640d2111f724544cbc50f7f130569ae1` | MIT | `frontend-slides`: template-pack selection discipline and deck structure. |
| https://github.com/jakubkrehel/skills | `185cb53a3035d48212cb9b553770400c89e249f3` | MIT | `ui-design` craft details, `ui-motion` motion craft, `engineering` agent operations (AFK, ledger, upskill). |
| https://github.com/oso95/scroll-world | `71cc36d3bb150248ae36a2c552f9cbf88802a79c` | MIT | `ui-motion` motion craft: scroll-driven motion, seamless sections, mobile chains, media priming. |
| https://github.com/Leonxlnx/taste-skill | `952435f63acece7d2fcb4b4d3c1786c1c43603e0` | MIT | `ui-design` art direction and craft details: house rules and the real-browser gate. |
| https://github.com/nextlevelbuilder/ui-ux-pro-max-skill | `7a2be2524d438f1b9518172cdefcafde63d8ef9a` | MIT | `ui-design` design intelligence, `design-system` token architecture, `frontend-slides` slides material. |
| https://github.com/nutlope/hallmark | `04977e15f3dfd6ee4b74c887dac3eb52665d6c92` | MIT | `ui-design` art direction and craft details: one idea per screen, deal a direction, floor rules. |

No upstream repository's full text, assets, or directory structure is included.
AzSkills keeps its independently written module contracts and paraphrases the
transferable methodology into its own references. Two repositories are
Apache-2.0 and the rest are MIT; the upstream project is named here and in the
owning module's References section wherever a concept is retained closely.

## Motion and sound integration (December 2026)

Four upstream skill repositories were studied for motion and audio work, each
read at a pinned commit. None is mechanically vendored.

| Repository | Pinned commit | License | Where the material landed |
| :--- | :--- | :--- | :--- |
| https://github.com/feitangyuan/onetake | `10ca725efa17697e31fd48394df0921b18509d97` | PolyForm Noncommercial 1.0.0 | `remotion-production` motion and video modes: `plugins/remotion-production/references/onetake-motion.md`, linked from `motion-composition.md` and `skills/modules/remotion-production.md`. Idea-level reference only; no text is reproduced because the license is noncommercial. |
| https://github.com/Shouzhuo03/Shouzhuo-SFX-skill | `ef093457066554da4afbbdcc1d3f03b925de54ac` | MIT | The new `sound` plugin: `plugins/sound/references/sfx-synthesis.md`, `sfx-library.md`, `voice-production.md`, `audio-analysis.md`. |
| https://github.com/lgwanai/sound-skill | `bb557220451ac5312e8e9c09027d8b7b7f9763c1` | No license file found (pyproject metadata only); treated as reference only | The `sound` plugin: voice production and audio analysis method boundaries recorded in `plugins/sound/skills/sound/SKILL.md` and its references. |
| https://github.com/vibe-motion/sound | `5cedc7e0fd0f2021221198184c778c50d5228fdd` | No license file found; treated as reference only | The `sound` plugin: SFX timing, library selection, and mix measurement discipline in the same references. |

AzSkills keeps one owner for each capability: `remotion-production` owns the
motion film, and the standalone `sound` plugin (parent `visual-production`)
owns audio. The prose, cue-sheet contract, mode table, measurement gates, and
icon are independently authored. No upstream skill directory, prompt text,
script, sample, or asset is copied. Upstreams with no license file are credited
as methodology sources only and are not redistributed.

## Motion systems study (December 2026)

The Wabi Press motion grammar in `plugins/ui-motion/references/wabi-press-motion.md`
and its Remotion cross-links were informed by the following public repositories,
reviewed at pinned commits. AzSkills paraphrases transferable methods; it does
not include upstream source, examples, prompts, artwork, animation files, or
runtime code. Listed licenses describe the reviewed repositories and do not
grant rights to material outside their scope.

| Repository | Pinned commit | License observed | Where the method landed |
| :--- | :--- | :--- | :--- |
| https://github.com/flohoeller/affectui | `df12def2ae3a1d9ac4078e19d58c5b6e9d8a4ab5` | MIT | Task-specific agent status and calm component motion in the grammar's meaning and stillness rules. |
| https://github.com/airbnb/lottie-web | `bede03d25d232826e0c9dca1733d542d8a7754fb` | MIT | Authored asset and segment control guidance for deterministic placement. |
| https://github.com/motion-canvas/motion-canvas | `7b91435c301d530351dcf5ebb91dd139c002e405` | MIT | Composable timing, parallel/serial flow, tween and spring concepts. |
| https://github.com/juliangarnier/anime | `271ec6787976305647d63cb4d406a8b3ca4fe447` | MIT | Property choreography and ordered staggering. |
| https://github.com/mattdesl/gifenc | `27db5b982dba701ca440b55ea36fad3999040973` | MIT | Explicit quantize, palette, frame-delay and encoded-output checks. |
| https://github.com/remotion-dev/skills | `5aa7ec5dea3e3f8dcb97345393b05a4f43648e1a` | No license file found at reviewed commit; methodology reference only | Frame-local derivation, renderer constraints, and render verification. No text or skill files are redistributed. |
| https://github.com/konvajs/konva | `b836e3c6a0cdda3995e67a6f8a3acf62213e270b` | MIT in repository; GitHub SPDX metadata was NOASSERTION | Scene graph, interaction, layer, and export boundaries. |
| https://github.com/franciscop/ola | `b269059c570405421acfcc55c84b3347cbeb0674` | MIT | Small numeric interpolation as a focused technique, not a required dependency. |
| https://github.com/motiondivision/motion | `95c12c662dafdc03a923567d930a132b33e585f4` | MIT | Gesture, layout, and scroll-linked motion as optional interaction capabilities. |
| https://github.com/jonobr1/two.js | `47dc4f43974fc439a5f74bb800362a17bd5779e4` | MIT | Renderer-agnostic 2D scene representation and output choice. |
| https://github.com/lume/lume | `6336e365f1c02af6316017bcd6d7f79bd2efe13b` | MIT | Composable HTML graphics and reusable behavior boundaries. |
| https://github.com/ManimCommunity/manim | `637c86fd63af247eee6adde55fb9280a8e2ac422` | MIT | Semantic animation groups, succession, and lagged starts. |
| https://github.com/CreateJS/TweenJS | `6df2b9ce7e68d3d824cc490b67cab2bc3204810a` | MIT | Deterministic timed steps separated from discrete side-effect actions. |
| https://github.com/jeremyckahn/shifty | `cfef1157a8f9278e7ca4d4e5723c53faad8ed31e` | MIT | Small interpolation core and explicit lifecycle concepts. |

The project retains one owner per concern: `ui-motion` governs live interface
motion and its accessibility contract; `remotion-production` governs rendered
composition time. No library is installed or promoted to a universal engine.

## Academic writing plugin (December 2026)

The `academic-writing` standalone plugin was informed by three public
skill repositories, each read at a pinned commit. None is mechanically
vendored, and no upstream skill directory, checklist, script, or asset is
copied.

| Repository | Pinned commit | License | Where the material landed |
| :--- | :--- | :--- | :--- |
| https://github.com/CaseCoding/academic-writing-skill | `37e2e242bbc011d8791a4df1ee5bc074557063d3` | MIT | Argument-first drafting, literature positioning and snowballing, reference verification, reviewer-mode critique, rebuttal handling, results reporting, and academic prose quality across `references/`. |
| https://github.com/aipoch/medical-research-skills | `e12621d6a3bdc8ef2def65d467bcf0590cbf761a` | MIT | Cross-manuscript consistency discipline (sample-size, endpoint, figure and supplement drift) in `references/reference-integrity.md`; multi-perspective simulated review in `references/review-and-rebuttal.md`. |
| https://github.com/duyunzhoudyz/dyz-med-paper-skills | `e8cb6155163a531f064031df9200b0c5052a465e` | PolyForm Noncommercial 1.0.0 | Idea-level reference only: argument-map and paragraph-plan discipline, authority order for conflicting sources, pre-submission multi-lens review. No text is reproduced because the license is noncommercial. |

The plugin is AzSkills' own writing. It credits the upstream projects as
inspiration and keeps its guidance independent and reusable under the
repository's MIT license.

## Medical manuscript writing (December 2026)

The medical manuscript branch of `document-writing` was informed by two public
medical-writing skill repositories, each read at a pinned commit. Neither is
mechanically vendored.

| Repository | Pinned commit | License | Where the material landed |
| :--- | :--- | :--- | :--- |
| https://github.com/Aperivue/medsci-skills | `fc74a452884872b0e5fb975b4a4b505304cb39b3` | MIT | `skills/modules/medical-manuscript.md`; `plugins/writing/references/medical-manuscript/imrad.md`, `reporting-guidelines.md`, `peer-review.md`, `english-precision.md`. |
| https://github.com/aipoch/medical-research-skills | `e12621d6a3bdc8ef2def65d467bcf0590cbf761a` | MIT | Methods PICO structure and reporting-guideline quick reference (`imrad.md`, `reporting-guidelines.md`); meaning-preserving English editing (`english-precision.md`); point-by-point response modes (`peer-review.md`). |

AzSkills keeps one owner for the capability: the Writing plugin's
`document-writing` module. The IMRAD ordering, intake and outline discipline,
claim-boundary rules, citation-placeholder discipline, reviewer classification,
and deterministic consistency checks are rewritten into the AzSkills contract
and its references. No upstream skill directory, checklist text, journal
profile, exemplar, or script is copied. Several official reporting checklists
cited by the upstream material carry their own licenses, some non-commercial;
the AzSkills reference summarizes items in its own words and points authors to
the official sources.

## UI craft tool review (December 2026)

Fifteen public repositories were reviewed at pinned commits for the UI craft
round. None is installed, vendored, or shipped as a plugin dependency. The
table records what each source contributed and whether AzSkills uses it
directly, suggests it only for a target project that already has the matching
stack, or deliberately does not adopt it. The selection rationale lives in
`docs/decisions/implemented/architecture/2026-12-17-ui-craft-tool-selection.md`.

| Repository | Pinned commit | License observed | Disposition |
| :--- | :--- | :--- | :--- |
| https://github.com/erkamyaman/unslop-anything | `645fc9898720588c8d4a0d2c4ef3035bbaea280a` | MIT | Absorbed method: scoped diagnosis, staged treatment, truth checks, false-positive triage, task-wiring preservation, and product-specificity review in `ui-design`; detector, scripts, and report machinery are not adopted. |
| https://github.com/Leonxlnx/taste-skill | `952435f63acece7d2fcb4b4d3c1786c1c43603e0` | MIT | Absorbed method: house rules and the real-browser gate in `ui-design` craft and art direction. |
| https://github.com/nextlevelbuilder/ui-ux-pro-max-skill | `b8120d26abb98dd435d8fdc47f780e44475b357b` | MIT | Absorbed method: design intelligence and token architecture; its broad data packs are not copied. |
| https://github.com/pbakaus/impeccable | `476a2f7f355f3787f9239d553344305d546c070d` | Apache-2.0 | Absorbed method: concrete anti-slop fixes and critique/audit framing; no CLI is brought in. |
| https://github.com/fontsource/fontsource | `07ceae59982cd7baeaf7761be70e8da88c92ff1f` | MIT | Conditional suggestion for a target project that needs self-hosted fonts; AzSkills has no font runtime. |
| https://github.com/shadcn-ui/ui | `a934a52d241f9c6648a153680ea52bd13eb924a1` | MIT | Conditional suggestion for an existing React/Tailwind product; not applicable to AzSkills plugins. |
| https://github.com/lucide-icons/lucide | `4efd7845f98665cbc764c055fa90f3ac526ffc90` | ISC in the repository; GitHub metadata reported NOASSERTION | Icon consistency reference only; the repository keeps its own 24px SVG family. |
| https://github.com/radix-ui/primitives | `3c6720f26f784c0136162a41419627d0bf7ca6fa` | MIT | Conditional suggestion for a React product that needs unstyled accessible primitives; no dependency added. |
| https://github.com/emilkowalski/skills | `2f93ed7588b98677c9c7906ff60f9691dc4dd50a` | MIT | Absorbed method: motion construction, review, audit, and vocabulary in `ui-motion`. |
| https://github.com/motiondivision/motion | `95c12c662dafdc03a923567d930a132b33e585f4` | MIT | Absorbed as an optional interaction capability; no runtime is bundled. |
| https://github.com/emilkowalski/sonner | `54696217303eb4ba3b14ff6abd9aa7d69e3a38ec` | MIT | Absorbed method: toast and feedback semantics in the preview's pending/result states; no React component is copied. |
| https://github.com/microsoft/playwright | `d4b2d94168e1ccf49a2e1105cef3f2fec7f342a0` | Apache-2.0 | Verification tool for rendered QA; used locally, not shipped. |
| https://github.com/storybookjs/storybook | `59de6900fe45553a36cfc356b23db5397286b2a7` | MIT | Not adopted: AzSkills has no component library large enough to justify it. |
| https://github.com/GoogleChrome/lighthouse | `4e27b45319cd1cea5229a1c0100d7901e985491d` | Apache-2.0 | Conditional verification for a target Web product; not run against this preview. |
| https://github.com/dequelabs/axe-core | `2c38c3e16dc302b228424e60f42b3e8fa34c43ce` | MPL-2.0 | Conditional accessibility check for a target Web product; not run against this preview. |

The supplied links covered fifteen repositories. Upstream text, code, assets,
detector, and directory structure are not reproduced. Licenses describe the
reviewed repositories, not AzSkills' own material.
