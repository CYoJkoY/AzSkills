# Agent Note: Integrate ten upstream skill repositories, merge Delivery Loop into Engineering, and drive RAEA from a local service

Status: implemented

## Problem

Three requests arrived together. First, ten public skill repositories had to enter the AzSkills catalog with sensible splitting and merging, and hooks could be added, removed, or optimized where justified. Second, Delivery Loop looked like it overlapped Engineering because both supervise the development process, and Engineering carried too many separate hooks. Third, RAEA Visual relied on prompt guidance even though a local RAEA application exists, so it should drive that application through an MCP or CLI service when one is available.

The existing catalog already owned most of the territory: `ui-design`, `ui-motion`, `design-system`, `frontend-slides`, `remotion-production`, `scientific-figures`, `logo-generator`, and `style-presets` covered interface, motion, design contracts, decks, video, and figures. The task was therefore an integration and consolidation problem, not a greenfield one.

## Decision

Integrate by theme rather than by repository. Each upstream repository was read at a pinned commit and its material was routed to the module that already owns the concern, with new references added only where the existing reference set had a real gap.

- `ui-design` gained `craft-details.md` (one idea per screen, nested radii, exact spacing and motion values, the real-browser gate, typography, color, surfaces, icons) and `art-direction.md` (dealing a committed direction, texture and depth with constraint, editorial rhythm, distinctiveness), distilled from hallmark, taste-skill, jakubkrehel better-*, ai-website-cloner-template, and ui-ux-pro-max.
- `design-system` gained `stitch-design-md.md` and `token-architecture.md` from stitch-skills and ui-ux-pro-max.
- `frontend-slides` gained `template-selection.md`; `remotion-production` gained `motion-composition.md`; `ui-motion` gained `motion-craft.md` (including scroll-world scroll-driven motion).
- `engineering` gained `agent-operations.md` for AFK runs, ledgers, and upskill from jakubkrehel.
- A new `diagrams` module owns technical diagram authoring, with four references from archify and diagram-design; it composes `design-system`, `ui-design`, `scientific-figures`, and `frontend-slides`.

Delivery Loop was merged into Engineering because the two describe one lifecycle: Delivery Loop is the unattended execution loop and Engineering is the workflow, decisions, and quality discipline it runs. Keeping them as separate plugins duplicated ownership of the same process. The `delivery-loop` module id stays as a canonical module for routing compatibility, while its modules, references, scripts, and guards now ship inside `engineering`.

Engineering's hooks were consolidated behind a single dispatcher. `engineering-hooks.json` now holds six command entries instead of a long list of per-file commands; `dispatch.ts` routes lifecycle events to the existing handlers and `hook-result.ts` shares the result contract. Each original guard keeps its behavior and is still covered by its own tests, so the count dropped without removing checks.

RAEA Visual now prefers a local service. `plugins/raea-visual/mcp/raea-server.ts` exposes `raea_context`, `raea_check`, `raea_goal`, `raea_guide`, `raea_show`, and `raea_render`, declared through `.codex-plugin/mcp.json` and `plugin.json` `mcpServers`, with the `RAEA_CLI` environment variable overriding the default `raea` binary. The skill keeps its prompt guidance as the fallback for when no local service is installed.

## Alternatives considered

- One plugin per upstream repository: faithful to each source but creates ten overlapping skills for concerns the catalog already owns, and multiplies routing aliases without adding capability.
- Copying upstream trees wholesale: fastest to assemble, but imports unrelated examples, assets, and context, and contradicts the catalog's independent-contract design.
- A separate `diagrams` skill per diagram type: avoids one large module but fragments a single craft (budget, routing, labels, verification) that applies to every type; one module with modes is the smaller interface.
- Keeping Delivery Loop separate: preserves the current marketplace shape, but leaves two plugins owning the same development lifecycle and two places to update the same rules.
- Deleting per-hook files outright to reduce the count: fewer files, but silently drops checks; a dispatcher keeps every handler and its tests while reducing the registered command count.
- RAEA as prompt-only, or MCP-only: prompt-only wastes the local application; MCP-only breaks when the service is absent. Preferring the service with a documented fallback covers both.

## Consequences

The catalog grows to include `diagrams` and the ten repositories are recorded with pinned commits and licenses in `docs/THIRD_PARTY_NOTICES.md`. The marketplace now ships `engineering` with Delivery Loop inside it, so installs that relied on a separate `delivery-loop` plugin follow the merged plugin; the module id remains routable. Engineering's hook registration is shorter and centralized, which makes future hook work a dispatcher change rather than a manifest edit, at the cost of one indirection when debugging a handler. RAEA Visual gains real local operation when `raea` is installed and degrades to its existing guidance otherwise.

Risks: the dispatcher must keep every handler's exit and output semantics, so its tests are the guard against silent behavior loss; the `diagrams` module must be kept within the contract limits (ASCII-only, line and description caps); and the RAEA MCP server depends on the local CLI's tool set, which changes with `raea` versions and is read from the service at call time rather than hardcoded.

Validation: `npm run check` runs typecheck, the catalog and skill validators, routing generation check, the design and editorial gates, and the full test suite including the new `test:hook-dispatch` and the delivery-loop tests; `npm run test:engineering` additionally verifies the decision-note schema. The RAEA MCP server was verified by a handshake, a `tools/list` call, and a real `raea_guide` invocation against `raea 0.1.17`.
