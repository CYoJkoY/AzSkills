# Verify and package a Brotato mod

## Development checks

1. Confirm `project.godot` has `config_version=4` for the 3.x engine line.
   Check the manifest ID and hard dependency, registry type, case-sensitive
   paths, unique IDs, and CSV-to-translation references. Open changed
   resources and scenes in the matching editor and check unresolved imports.
2. Use the configured **Godot Dev** tools, specifying the test project's root.
   Use an isolated development copy or test profile to protect saved data.

   ```powershell
   node "$GodotDevRoot/scripts/check-godot-3x.ts" --root "$ProjectRoot"
   node "$GodotDevRoot/scripts/project-runtime.mjs" --project "$ProjectRoot" -- --headless --quit
   ```

   An immediate quit is a startup check, not a gameplay test. For behavioral
   assertions use the runtime runner and an explicit test script or scene. If
   the matching runtime is unavailable, report the static evidence and leave
   the runtime test unverified; do not fall back to the 4.x engine.
3. Read the Mod Loader log first: did it find and enable the mod, resolve the
   dependency and instantiate `mod_main.gd`? Next check NCL's content report
   or error for `NewContentData.tres`, duplicate IDs, and missing resources.
   Finally check that the data appears in its game service or UI with its
   content-pack, DLC and unlock conditions met. For a translation-only mod,
   check `tr()` instead of expecting a particular resource-group count.
4. Boot with only NCL and the test mod, then with a second dependent mod.
   Test no DLC, each supported owned/enabled combination, disable/re-enable,
   and save/resume. Run the feature's solo and co-op cases. Keep in-game,
   visual/controller and save-compatibility evidence distinct from static or
   headless results.

## Mod Loader release ZIP

This is not the Codex plugin archive. Follow the target Mod Loader layout and
compare to the pinned [NCL release workflow][release]:

```text
<archive root>/
  mods-unpacked/<Namespace>-<ModName>/
    manifest.json
    mod_main.gd
    NewContentData.tres
    ... mod-owned resources and translations ...
  .import/  (generated files, only when required)
```

Prepare imports in an isolated staging project at the final `res://` paths.
Include generated `.translation` resources, required asset `.import` metadata,
and the imported files they reference. The upstream workflow removes build-only
`*.csv.import`, `*.md5` and `.gdignore`; retain runtime remaps needed by other
assets. Verify archive integrity, path case, and resource resolution against the
ZIP plus declared dependencies. Boot the ZIP in a clean target profile. Exclude
game files, dependency archives, and development-only files. If preparing a
release tag, match its version with `manifest.json`; previewing a build does not
authorize tagging, uploading, or altering the installed stack.

[release]: https://github.com/CYoJkoY/Yoko-NewContentLoader/blob/7b81d5dd124569d24ea629e136bca0ec8ece758c/.github/workflows/release.yml
