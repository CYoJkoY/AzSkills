# Gameplay, resources and co-op

## Data and behavior

- Start with the closest vanilla resource. For a mode exposed through difficulty
  selection, use native `DifficultyData` under `content/difficulties/` when its
  fields are sufficient. Register it in `difficulties`. Gate gameplay by its
  stable ID and keep the ordinary game path unchanged. Prefer native controls,
  fonts, panel styles, focus and cancellation for menus.
- For a configurable item effect, put the behavior in a dedicated script and
  each effect instance in `<item_name>_effect_<index>.tres`; list the resources
  explicitly in the item's `effects` array. Reuse native types when they fit.
  Verify that `Effect.value` and exported fields affect gameplay. Where the
  project supports curses (including YzTato), define the curse direction for
  every parameter and check how the modifier handles `is_negative`. A cooldown
  meant to lengthen must not be divided by the curse multiplier. Test base,
  cursed and boundary values separately.
- Keep runtime behavior in `gameplay/`, Script Extensions in `extensions/`,
  and scenes and controllers in `ui/`. Use explicit script paths rather than
  assuming NCL registers global classes. Preserve the original methods for
  unaffected behavior. For persistent effect state, declare defaults in
  `tracked_effects` and use the target version's RunData tracking by key hash
  and player index. Test new runs, resume from earlier saves, and migrations
  when an existing key changes structure.
- For end-of-wave work, the pinned NCL release exposes `before_wave_rewards`,
  `after_wave_rewards`, `before_end_run_scene` and `before_change_scene` on
  the `Main` extension. Use `ncl_register_end_wave_hook` and pair it with
  `ncl_unregister_end_wave_hook` using the same stage, receiver and method.
  Lower priorities run first; avoid relying on registration order for ties.
  Verify the installed API and callback arguments, then test repeated waves,
  reset and re-entry without duplicate callbacks.

## Tower-defense workflow

Record seed, endpoints, unit eligibility, placement rules and state ownership
before changing navigation. Keep the difficulty, icons and translations separate
from the arena logic.

| Concern | Checkable design |
| :--- | :--- |
| Routes | Generate a connected lane from a deterministic seed. Provide a fallback if generation cannot connect the endpoints. Test ordinary enemies, elites and bosses, including enemy collisions; bound searches and do not recompute for each enemy every frame. |
| Placement | Where free placement is required, check boundaries, collisions and route connectivity from spawn and live enemies before committing. Reject blocked layouts without consuming stock. Verify routes update after accepted placements. |
| Shop | Keep native-style offers, refresh, locking and focus. Filter the offer roll to eligible structures or unlocked characters rather than bypassing it with direct placement. Purchases enter the player's deployment stock. Keep the between-wave shop intact unless asked to change it. |
| Co-op | Keep currency, offer locks, cursor, stock and focus player-indexed. Define solo and co-op pause separately; blocking one player's input is not a global pause. Apply purchase/deployment as a single state change and test simultaneous inputs. |

Regression cases: unchanged vanilla modes, repeatable seeded routes, failed
generation and placement, separate two-player inputs, pause/resume, wave
cleanup and save/resume if supported. Test controller navigation, vanilla UI
parity and representative enemy/deployment counts in the game.
