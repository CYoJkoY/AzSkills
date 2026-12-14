# Script layout for Godot 4.x (4.8)

Reference for the `godot-4-dev` skill. This is a readability guideline for
GDScript 4.8 files, not a parser rule. It reflects the language as documented
for Godot 4.8 (the API snapshot in this plugin is 4.8-stable). Unlike the
`godot-3-dev` mod layout,
there are no mandatory divider lines, no `<ext>_*` name prefixes, and no
checker gate: the 4.x checker does not enforce a layout. Adopt the dividers
below only when the project itself uses them; otherwise keep the same order
without the banner lines.

## Why a fixed order helps

GDScript has no visibility modifiers and no file-level structure, so a reader
finds a function by the shape of the file. A stable order makes a file a table
of contents: what the script is, what it exposes, the entry points the engine
calls, the code they call, the reusable helpers, and the signal handlers. A
diff then shows which layer changed.

## The order

1. **Header**: `@tool`, `@icon`, `class_name`, `extends`.
2. **Documentation**: `##` doc comments for the class and its members.
3. **Signals**, then **enums**, then **constants**, then **static
   variables**.
4. **Exported variables**, grouped with `@export_group`/`@export_subgroup`.
5. **Plain variables**, then **`@onready` variables**.
6. **`_init`**, then the engine lifecycle callbacks in engine order
   (`_enter_tree`, `_ready`, `_process`, `_physics_process`, input
   callbacks, `_exit_tree`, `_notification`).
7. **Public methods**: the script's own API, typed and documented.
8. **Private helpers**: `_prefixed` functions used by the above.
9. **Signal handlers**: `_on_<signal>` methods, last.
10. **Inner classes**: at the end, or in their own file when they grow.

Classify by caller: a `connect()` target is a signal handler; an
engine-dispatched callback is a lifecycle callback; anything another script
may call is public; anything only this file calls is a helper.

## Header and declarations

```gdscript
@tool
class_name Boss
extends "res://enemy.gd"

## A boss that applies an aura while it is alive.

signal died(by: Node)

enum Phase { INTRO, FIGHT, ENRAGED }

const AURA_RADIUS := 120.0
const MAX_HEALTH := 500

static var alive_count: int = 0

@export_group("Combat")
@export_range(0.0, 30.0, 0.5) var aura_duration: float = 5.0
@export var phase: Phase = Phase.INTRO

var target: Node2D

@onready var sprite: Sprite2D = $Sprite2D
@onready var hitbox: Area2D = %Hitbox
```

- `@tool` is always first. `class_name` before `extends` is accepted; keep
  one order across the project.
- Group exports with `@export_group`/`@export_subgroup` instead of comment
  banners.
- `@onready` variables come after plain variables so a reader sees the
  tree-dependent ones together.
- `##` doc comments attach to the class or the member below them and surface
  in the editor's documentation panel; `#` comments stay for implementation
  notes.

## Lifecycle callbacks

```gdscript
func _init() -> void:
	alive_count += 1

func _ready() -> void:
	super._ready()
	died.connect(_on_died)
	hitbox.body_entered.connect(_on_hitbox_body_entered)

func _process(delta: float) -> void:
	super._process(delta)
	update_aura(delta)

func _physics_process(delta: float) -> void:
	super._physics_process(delta)
	move(delta)

func _exit_tree() -> void:
	alive_count -= 1
```

- Keep each callback short; move the work into a named method.
- Call `super` only when an ancestor script defines the callback. See
  [virtual callbacks](virtual-callbacks.md).
- Do not chain `_notification`.

## Public methods and helpers

```gdscript
## Starts the fight and returns whether the boss was idle.
func start_fight() -> bool:
	if phase != Phase.INTRO:
		return false
	phase = Phase.FIGHT
	begin_attack_cycle()
	return true

func _begin_attack_cycle() -> void:
	await get_tree().create_timer(1.0).timeout
	if not is_instance_valid(self):
		return
	choose_attack()
```

- Every public method has a typed signature and a short doc comment.
- After `await`, re-check validity before touching the node.
- Private helpers start with `_`; do not name a helper like an engine
  virtual (`_ready`, `_process`, `_draw`) unless it is the override.

## Signal handlers

```gdscript
func _on_died(by: Node) -> void:
	queue_free()

func _on_hitbox_body_entered(body: Node2D) -> void:
	if body.is_in_group("player"):
		apply_damage(body)
```

Name handlers `_on_<signal>` or `_on_<emitter>_<signal>` and keep them last,
matching the `connect()` calls in the lifecycle block.

## Optional dividers

If the project already uses section banners, reuse its exact style. A
divider is a comment, so it never changes parse behavior; an inconsistent
style is worse than none. Example:

```gdscript
# --- Lifecycle ---------------------------------------------------------

# --- Public API --------------------------------------------------------

# --- Signal handlers ---------------------------------------------------
```

## Review checklist

- [ ] Header order is `@tool`, `@icon`, `class_name`, `extends`.
- [ ] Signals, enums, constants, exports, variables, then `@onready` variables.
- [ ] Lifecycle callbacks are in engine order and short.
- [ ] `super` appears only where an ancestor script defines the callback.
- [ ] Public methods are typed and documented; helpers are `_prefixed`.
- [ ] Signal handlers are last and named after their signal.
- [ ] Dividers, if any, match the project's existing style.
