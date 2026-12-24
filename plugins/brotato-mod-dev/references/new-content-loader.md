# NewContentLoader integration

The reference stack is **NCL 1.5.0 / Brotato 1.2.0.6 / Mod Loader 6.3.0**,
with the **3.x engine line**, as documented in the pinned [manifest][manifest]
and [developer guide][guide]. Verify other combinations in the target project.

## Registration

1. Put `manifest.json`, `mod_main.gd`, and `NewContentData.tres` in
   `mods-unpacked/<Namespace>-<ModName>/`. Declare `"Yoko-NewContentLoader"`
   in top-level `dependencies`. Match the folder to the manifest's namespace
   and name, including case.
2. Attach `res://mods-unpacked/Yoko-NewContentLoader/NewContent.gd` to the root
   resource. When a registry needs custom behavior, inherit that script and use
   the same script across layers. Ordinary content needs no subclass and should
   not manually call `add_resources()` or register the same assets with a
   service. The loader owns registration and teardown.
3. Author separate native `.tres` resources and assign them to the matching
   fields, such as `items`, `characters`, `weapons`, `difficulties`, `effects`,
   `upgrades`, `challenges`, or `zones`. Check the [actual exports][resource].
   Group resources by type under `content/` and give each a stable, namespaced
   ID. Where applicable, use the full mod ID as `required_item_set`, after the
   `script` assignment in text resources. Use each weapon tier's `my_id`, not
   `weapon_id`, for `extra_starting_weapons` entries.
4. Treat `mod_main.gd` as the Mod Loader entry point, not a content registry.
   A data-only mod can use `extends Node` without `_init`. For behavior, install
   only the needed script extensions by path and preserve parent behavior for
   unaffected modes. See [gameplay](gameplay.md).

NCL discovers active, loadable mods with the declared dependency. See the
[discovery code][discovery] for discovery order and
`ProgressData.ncl_get_content(mod_id)`. A non-null lookup does not prove that
the content is currently registered or appears in a game pool.

## CSV localization

- Keep one authoritative UTF-8 file such as `translations/<ModName>.csv` with
  a `keys,en,...` header, unique namespaced keys and consistent columns. Quote
  cells with commas, quotes or newlines and double embedded quotes. Preserve
  existing keys and locale columns during migration.
- Import the CSV in the matching editor. Reference each generated
  `.translation` as type `Translation` in the registry's `translations` array,
  not the CSV or its `.import` metadata. Let NCL register and remove translations;
  do not duplicate strings or call `TranslationServer.add_translation()` from
  the mod entry point. Verify resolution in the intended locales.

## DLC and compatibility

| Registry | Scope |
| :--- | :--- |
| `NewContentData.tres` | Required common layer; no references requiring unowned DLC |
| `NewContentDataDLC1.tres` | Optional `abyssal_terrors` content |
| `NewContentDataDLC2.tres` | Optional `primal_dread` content |

The pinned loader merges common, DLC1, then DLC2 when owned. Arrays generally
append and dictionaries merge, with special rules for some fields such as
starting weapons. Keep layers additive and IDs unique. Use the owning mod ID
as `required_item_set`; DLC ownership and run content toggles are separate.
Do not rely on pack toggles to unload gameplay extensions or zones. For DLC
script behavior, check the guide for the ownership-gated
`extensions/dlc_1_data.gd` or `extensions/dlc_2_data.gd` entry points rather
than installing those extensions unconditionally.

[manifest]: https://github.com/CYoJkoY/Yoko-NewContentLoader/blob/7b81d5dd124569d24ea629e136bca0ec8ece758c/manifest.json
[guide]: https://github.com/CYoJkoY/Yoko-NewContentLoader/blob/7b81d5dd124569d24ea629e136bca0ec8ece758c/docs/USAGE.en.md
[resource]: https://github.com/CYoJkoY/Yoko-NewContentLoader/blob/7b81d5dd124569d24ea629e136bca0ec8ece758c/NewContent.gd
[discovery]: https://github.com/CYoJkoY/Yoko-NewContentLoader/blob/7b81d5dd124569d24ea629e136bca0ec8ece758c/extensions/progress_data.gd
