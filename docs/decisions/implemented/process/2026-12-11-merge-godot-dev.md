# Agent Note: Merge the Godot 3.x and 4.x plugins into one godot-dev plugin

Status: implemented

## Problem

Godot support was split across `godot-3-dev` and `godot-4-dev`, two standalone
plugins with separate manifests, icons, and catalogs entries, but a request
almost always belongs to one engine generation and the agent has to pick the
right plugin before it can pick the right guidance. The two plugins also
carried same-named reference files (`api-3x-vs-4x.md`, `mechanical-check.md`,
`script-layout.md`, `virtual-callbacks.md`) with generation-specific content,
so they could not simply be copied into one flat directory without losing one
side.

## Decision

Merge both into `plugins/godot-dev/` with one manifest and two skill entries,
`godot-3-dev` and `godot-4-dev`. The split that matters is the engine
generation, not the plugin boundary, so each skill keeps its own GDScript
dialect: 3.x keeps the four-section mod layout, `connect(signal, target,
method)`, and the 3.6 API surface; 4.x keeps `super` discipline, typed
GDScript, annotations, `await`, Callables, and the 4.7 API surface. Neither
skill absorbs the other's habits, and both keep the official engine
documentation as the API authority.

References move to `references/godot-3x/` and `references/godot-4x/`, and the
two API-index generators become `build-api-index-3x.ts` and
`build-api-index-4x.ts`; the shared `runtime.ts` is the 3.x superset. The
merged plugin keeps the existing `godot-3-dev` icon (`assets/godot-3-dev.png`)
as requested, and the unused 4.x PNG is deleted. The plugin version is `2.0.0`
because the install unit and skill names changed, and the catalog lists both
skill names under the single `godot-dev` id.

## Alternatives considered

- Keep two plugins and add a routing skill above them: leaves two install
  units, two icons, and two catalog entries for one engine family.
- Merge into one flat directory: same-named references would silently
  overwrite each other, and the 4.x skill would lose its 4.7 guidance.
- One combined skill: forces 3.x and 4.x rules into one answer, exactly the
  mixing both skills forbid.

## Consequences

The marketplace drops from 10 to 9 independent plugins and the standalone
count from 6 to 5. Installations of `godot-3-dev` or `godot-4-dev` are replaced
by `godot-dev` on upgrade. Checker invocations, CI self-tests, and the packaged
catalog paths now point into `plugins/godot-dev/`.

Validation: `node src/package-plugin.ts --refresh` followed by
`node src/check-marketplace.ts`, `node src/validate-skills.ts`,
`node src/validate-catalog.ts`, `node src/generate-routing.ts --check`,
`npm run typecheck`, `node src/test-package-plugin.ts`, and both checkers'
`--self-test` (65 and 45 fixtures) pass.
