# Brotato Wiki editing map

Use the [live editing guide](https://brotato.wiki.spellsandguns.com/Wiki_Editing)
and raw source of the target and its templates. This map was checked against
guide revision 8618 on December 5, 2026; it is not a frozen specification.

## Find the owner

| Requested change | Inspect before editing |
| :--- | :--- |
| Character stats, unlocks, or starting equipment | Article templates and `Template:Character_Data`; generated starting weapons can also depend on `Module:GetStartingWeaponsTableForCharacter` |
| Item or weapon stats | `Template:Item_Data` or `Template:Weapon_Data`, the infobox and table consumers, and tier-specific values |
| Elite or boss mechanics and values | Article plus `Template:Elite_Data` or `Template:Boss_Data`, as applicable |
| Weapon class membership or bonuses | `Template:WeaponClass` and the class/table templates used by the target |
| Notes, strategy, or update history | The relevant article section and any versioned patch page it cites |
| Mod content | The existing `Mod:` page, its own data and templates, and the mod author's versioned source |

A proposed change to a shared source can affect several pages. Inspect
representative consumers and describe that scope; do not duplicate shared
values into prose merely to make one rendered page appear fixed. Trace each
transcluded value to its actual owner, then return a focused patch for the user
to apply manually.

`Template:Character Data`, `Template:Item Data`, `Template:Weapon Data`,
`Template:Enemy Data`, `Template:Boss Data`, and `Template:Elite Data` store many
independent entries in one page. Propose changes to one entry at a time (read
entry and revision, preview, return a focused patch) rather than filling in a
whole table at once. A new entry goes in just before the top-level `#default`
branch; never rewrite the surrounding entries.

Article pages also change one section at a time: replace the body of a single
`== Heading ==` and leave every other section untouched. A parent heading owns
its subsections, so target the deepest heading you mean to edit. The index
pages `Items`, `Weapons`, and `Characters` list entries as
`{{TableRowItem|Name}}`, `{{TableRowWeapon|Name}}`, and
`{{TableRowCharacter|Name}}` rows; insert a new row before an existing anchor
rather than regenerating the list. The assistant provides the patch; the user
applies it in the wiki browser.

## Page families and compatibility

- Character pages commonly use `{{Infobox_Character_Helper}}`, `{{Character}}`,
  `{{CharacterUnlockedBy}}`, `{{CharacterUnlocks}}`,
  `{{GenerateCharacterStartingWeaponsTable|name={{PAGENAME}}}}`, and
  `{{NavBoxCharacters}}`. Confirm which apply to the target.
- Weapon pages use `{{Weapon|type=melee}}` or `{{Weapon|type=ranged}}` and may
  use `{{WeaponPageClassText}}`. Infobox aliases and parameter spellings can
  differ between existing pages: inspect their definitions before changing
  them. Do not assume item or enemy pages share the character skeleton.
- The guide replaces `WeaponSet` with `WeaponClass`, `WeaponSetWeapons` with
  `WeaponClassWeapons`, `TableRowSet` with `TableRowWeaponClass`, and the old
  `Melee`/`Ranged` article templates with `Weapon|type=...`. Older live pages
  still contain these names. Preserve unrelated legacy calls; when touching
  one, verify its supported replacement rather than copying it into new work.
- Inline helpers include `{{MiniIconbox|Acid}}`, `{{StatIcon|Max HP}}`, and
  `{{Color|red|-10%}}`. Check parameter support before adding options. Keep
  game identifiers and numeric effects intact when translating nearby prose.
- `ToggleStart` needs a matching `ToggleEnd`. Inspect `StatsCard` and weapon
  tab/grid templates in the target rather than replacing interactive output
  with an improvised static table.
- DLC helpers include `DLCLink`, `DLCBadge`, and `GetDLCStatus`. Notices are
  DLC-specific: the guide distinguishes `DLCNotice` and
  `PrimalDreadDLCNotice`. Confirm the DLC and live helper semantics.
- Mod guides include `DefaultModInstall`, `ModDisclaimerText`, and mod-specific
  card/icon templates. Use these only after checking the target mod's actual
  installation and dependency requirements.

## Source checks

Use `== Section ==`, `[[Page]]`, `[[Page|label]]`, `{{Template|parameter=value}}`,
MediaWiki list markers, and `{| ... |}` tables where appropriate. Preserve
existing HTML-based table structures when they are part of the page's template
convention. Escape a literal pipe inside a table cell or template argument with
the appropriate MediaWiki mechanism, such as `{{!}}`, after checking context.

Before delivery, compare old and new source for:

- Balanced `{{...}}`, `[[...]]`, `{|...|}`, tags, and toggle pairs.
- Valid template names, required parameters, tier order, units, signs, and
  scaling; no invented local image files or broken section targets.
- Preserved categories, navigation, citations, and generated-data consumers.
- No accidental Markdown links, Markdown tables, or explanatory notes inside
  the copyable article source.
- Correct DLC/mod/version distinctions and unchanged unrelated material.

Do not treat matching delimiter counts as a parser or successful rendering.
Use `preview` from the plugin CLI and inspect the result for missing-template
output, broken images, Lua errors, and malformed tables. Preview is not a
saved edit.
