# Virtual callbacks and super in Godot 4.x

Reference for the `godot-4-dev` skill. Target engine: Godot 4.8
(`4.8-stable`, commit `6b1d9928`). The dispatch rule below was re-read in the
official 4.8 source; the measurement table was recorded on 4.7.2, where the
same mechanism applies, and is labelled as such.

## The rule

In Godot 4.x, an engine-dispatched callback runs **only at the most-derived
script level** that defines it. The engine does not walk the script chain for
you. An override that needs the base script's work must call `super()` or
`super._name(...)` itself:

```gdscript
extends "res://enemy.gd"

func _ready() -> void:
	super._ready()          # OK: enemy.gd defines _ready
	print("boss ready")

func _process(delta: float) -> void:
	super._process(delta)   # OK: enemy.gd defines _process
	apply_boss_aura(delta)
```

The opposite defect is just as real: `super._ready()` when **no ancestor
script** defines `_ready` is a parse error, even though the native
`Node._ready` exists:

```text
Parse Error: Cannot call the parent class' virtual function "_ready" because it
hasn't been defined.
```

So every `super._virtual()` call needs a matching definition in the script
inheritance chain, and every single-level override with base work needs one
`super` call.

## Measured dispatch (recorded on 4.7.2)

The table below was measured with a headless 4.7.2 run on two-script chains
(`base.gd` defines the callback, `child.gd` extends it) and three-script
chains for `_init`. "Most-derived only" means the child's body ran and the
base body did not. It has not been re-measured on 4.8; the 4.8 source below
shows the same dispatch path.

| Callback | Runs at | Observed log | super needed? |
| :--- | :--- | :--- | :--- |
| `_init` | most-derived only | `["child init"]` | yes, to run the base `_init` |
| `_enter_tree` | most-derived only | `["child enter"]` | yes |
| `_ready` | most-derived only | `["child ready"]` | yes |
| `_process` | most-derived only | `["child process"]` | yes |
| `_physics_process` | most-derived only | (same rule) | yes |
| `_exit_tree` | most-derived only | `["child exit"]` | yes |
| `_notification` | every level, engine-driven | `["child notify", "base notify"]` | no |

The chain log for a child with no `super` calls was
`["child init", "child enter", "child notify", "base notify", "child exit"]`:
each single-level callback ran only in the child, while `_notification`
reached the base script too.

An ordinary (non-virtual) method behaves the same way: the most-derived
definition runs, and `super.plain()` reaches the base one deliberately. A
measured log for `derived.gd` with `func plain(): super.plain(); ...` was
`["derived ready", "derived process", "base plain", "derived plain"]`.

## Why it is single-level

Godot 4.x dispatches these callbacks through the engine's virtual-call
mechanism, which resolves `_ready` and friends on the script attached to the
instance and calls it once. There is no `call_multilevel` in the 4.x GDScript
instance, unlike Godot 3.x. The base script's implementation is reachable only
through the explicit `super` call. `_notification` is the exception: the
engine sends each notification down the script chain, so every level's
`_notification` runs, and calling `super._notification(what)` duplicates the
base handler.

The 4.8 source states both halves directly. `Object::callp`
(`core/object/object.cpp`) forwards a method call to
`script_instance->callp(...)` once, so a virtual callback runs at one script
level. `GDScriptInstance::notification` (`modules/gdscript/gdscript.cpp`)
walks the whole script stack and carries the comment "notification is not
virtual, it gets called at ALL levels just like in C".

## Which callbacks are engine-dispatched

The `Node` family (from the 4.8 class reference): `_enter_tree`,
`_exit_tree`, `_ready`, `_process`, `_physics_process`, `_input`,
`_shortcut_input`, `_unhandled_input`, `_unhandled_key_input`,
`_input_event`, `_gui_input`, `_draw`, `_notification`,
`_get_configuration_warnings`,
`_get_accessibility_configuration_warnings`, `_get_focused_accessibility_element`,
and `_get_accessibility_element`. Other classes add their own, for example
`RigidBody2D._integrate_forces(state)` and the `AnimationMixer` callbacks.

The bundled checker resolves virtual names per engine base class from
`api-4.8.json`, so a callback that is virtual on `Node` is recognized on
every class that inherits from it.

## Correct patterns

Run base work first, then derived work:

```gdscript
extends "res://pickup.gd"

func _ready() -> void:
	super._ready()
	spawn_particles()
```

Skip base work on purpose, and say why in a comment:

```gdscript
extends "res://pickup.gd"

# The inherited pickup animation fights the boss intro; this override
# deliberately replaces it.
func _ready() -> void:
	play_intro()
```

Share initialization through a named method instead of a virtual:

```gdscript
# actor.gd
extends CharacterBody2D

func _ready() -> void:
	configure_actor()

func configure_actor() -> void:
	add_to_group("actors")
```

```gdscript
# player.gd
extends "res://actor.gd"

func _ready() -> void:
	super._ready()
	configure_actor()     # plain method: safe to call again
```

Handle `_notification` without chaining:

```gdscript
func _notification(what: int) -> void:
	if what == NOTIFICATION_PREDELETE:
		release_pooled_resources()
```

## The 3.x base-call syntax is gone

Godot 3.x writes `._ready()`. Godot 4.x rejects it; the replacement is
`super._ready()` or `super()`. The checker reports `GODOT3_BASE_CALL` for the
3.x form.

## Detection recipe

Search the whole script set, including inherited scenes and `@tool` scripts:

```text
^\s*\._(ready|enter_tree|exit_tree|process|physics_process|input|unhandled_input|unhandled_key_input|notification|draw|gui_input|input_event|integrate_forces)\s*\(
\bsuper\s*(\.\s*_|\()(ready|enter_tree|exit_tree|process|physics_process|notification|draw|gui_input)
```

For each hit:

1. Is it `._name()`? Replace it with `super._name()` or delete it.
2. Is it `super._name()` and no ancestor script defines `_name`? Delete it;
   the parser will reject it.
3. Is it `super._notification(...)` and an ancestor defines
   `_notification`? Delete it; the engine already calls every level.
4. Is it a single-level callback that overrides ancestor work and does not
   call `super`? Add one `super` call at the point where base work belongs.

## Review checklist

- [ ] No `._ready()`, `._process()`, `._physics_process()`, `._input()`, or other 3.x base call remains.
- [ ] Every `super._virtual()` has an ancestor script definition.
- [ ] Every single-level override with base work calls `super` once.
- [ ] `_notification` does not chain to a base `_notification`.
- [ ] Process and input toggles use `set_process*`, not a manual re-call.
