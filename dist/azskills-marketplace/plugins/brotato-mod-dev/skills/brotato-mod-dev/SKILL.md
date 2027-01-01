---
name: brotato-mod-dev
description: Use first for development in Brotato (土豆兄弟) projects, including mods-unpacked, GDScript, scenes and native resources. Create, migrate, review, debug, or package mods using Yoko-NewContentLoader (NCL) by default. Covers CSV translations, items, weapons, characters, effects, DLC, gameplay extensions, tower defense and local co-op.
---

# Brotato Mod Dev

Build native Brotato resources, register them through NCL, and keep gameplay
logic separate. This is for authoring mods, not editing the Brotato Wiki or
producing standalone artwork.

In a Brotato project, follow this workflow before generic engine guidance,
even when the request does not name the game. Use `godot-dev` for 3.x syntax,
engine APIs, static checks and the version-locked runtime. Preserve the
game's callbacks and mod conventions over generic layout suggestions.

1. Inspect the target project's instructions, `project.godot`, installed
   Brotato, Mod Loader and NCL versions, and the closest vanilla and working
   mod examples. Verify the installed version before using an NCL field or hook.
   Never change a project's engine version to fit a tool.
2. Before creating or redesigning UI, inspect the project's existing `.tres`
   resources and scenes. Start at the game root's `resources/themes/`
   (`res://resources/themes/`) for existing theme `.tres` files, then inspect
   the installed Brotato UI scenes and the closest working mod for matching
   templates. Confirm the directory and filenames in the target project;
   if unavailable, report that gap rather than inventing resource paths.
   A `.tres` is a resource, not necessarily a `Theme` or a complete UI template:
   check its declared type and distinguish it from `.tscn` control scenes.
   Inspect the nearest vanilla scene's `theme` assignment, inherited theme and
   local overrides. Reuse the matching existing `Theme` on the mod's UI root,
   or inherit it through the reused parent scene, so child controls share the
   game's styling. Prefer its existing fonts, icons and `StyleBox` resources;
   add only necessary mod-specific overrides instead of recreating them.
   Search by UI role and resource type, and read each candidate's script,
   inherited scene/resource, exported properties and dependencies before using
   it. Prefer an existing
   matching template over a new hand-built control tree or resource; adapt its
   values and composition while preserving game callbacks, theme/style, layout,
   focus and controller-navigation conventions. Only create a new UI resource
   when no compatible template exists or the requested behavior cannot be
   achieved by extending/composing one. Keep vanilla game files in place and
   reference them when supported. For isolated customization, create mod-local
   resources that reference the needed vanilla dependencies rather than
   bundling unmodified game files; do not mutate a shared vanilla theme at
   runtime. Report the reused resource/scene paths, or why a new resource is
   needed. Verify loading, theme inheritance and interaction states in the
   target Brotato version, including controller focus and disabled controls.
3. For new mods or migrations, default to `Yoko-NewContentLoader` as a required
   `manifest.json` dependency. Use root `NewContentData.tres` for ordinary
   registration and `translations/*.csv` for authored strings. Read
   [the loader contract](../../references/new-content-loader.md) and
   [the minimal example](../../examples/README.md). Ask before migrating a
   non-NCL mod when the user only requests a narrow fix.
4. Reuse the nearest native data scripts and game systems. Keep `mod_main.gd`
   small, and separate UI, gameplay, content, extensions and translations.
   For custom effects or a mode like tower defense, use
   [the gameplay guide](../../references/gameplay.md).
5. Preserve IDs, translations, save data and co-op behavior during migration.
   Replace old registration in the same change to avoid double registration.
   Check DLC ownership and content toggles separately.
6. Follow [the verification and packaging guide](../../references/verification.md).
   Start with resource checks, then use the target loader stack. Distinguish
   archive validity, observed in-game behavior, and manual controller/UI checks.
   Report the first failing layer and what still needs an in-game test.

NCL does not supply tower-defense rules, pathfinding, shops, or co-op isolation.
Do not bundle game files or dependency sources in the mod release.
