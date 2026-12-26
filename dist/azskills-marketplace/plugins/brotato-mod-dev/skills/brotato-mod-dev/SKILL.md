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
2. For new mods or migrations, default to `Yoko-NewContentLoader` as a required
   `manifest.json` dependency. Use root `NewContentData.tres` for ordinary
   registration and `translations/*.csv` for authored strings. Read
   [the loader contract](../../references/new-content-loader.md) and
   [the minimal example](../../examples/README.md). Ask before migrating a
   non-NCL mod when the user only requests a narrow fix.
3. Reuse the nearest native data scripts and game systems. Keep `mod_main.gd`
   small, and separate UI, gameplay, content, extensions and translations.
   For custom effects or a mode like tower defense, use
   [the gameplay guide](../../references/gameplay.md).
4. Preserve IDs, translations, save data and co-op behavior during migration.
   Replace old registration in the same change to avoid double registration.
   Check DLC ownership and content toggles separately.
5. Follow [the verification and packaging guide](../../references/verification.md).
   Start with resource checks, then use the target loader stack. Distinguish
   archive validity, observed in-game behavior, and manual controller/UI checks.
   Report the first failing layer and what still needs an in-game test.

NCL does not supply tower-defense rules, pathfinding, shops, or co-op isolation.
Do not bundle game files or dependency sources in the mod release.
