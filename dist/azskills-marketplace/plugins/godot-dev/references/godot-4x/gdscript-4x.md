# GDScript 4.x syntax and idioms

Reference for the `godot-4-dev` skill. Target engine: Godot 4.8, checked
against the official 4.8 documentation
(`https://docs.godotengine.org/en/4.8/`) and the bundled 4.8 API snapshot
(`api-4.8.json`, generated from `4.8-stable`). Everything here is GDScript
2.0, the language shipped with Godot 4.x. For the 3.x forms that must not
appear in a 4.x project, see [3.x and 4.x map](api-3x-vs-4x.md); for dispatch
and `super`, see [virtual callbacks](virtual-callbacks.md).

## Script header

```gdscript
@tool
@icon("res://icons/player.svg")
class_name Player
extends CharacterBody2D
```

- `@tool` must be the first statement, before `extends` and `class_name`. The
  4.8 parser rejects `@tool` placed after `extends` ("must be at the top of
  the script, before extends and class_name").
- `@icon` and `class_name` may sit before `extends`. `class_name` registers a
  global type; a name that collides with a native class is rejected.
- `extends` accepts a native class (`Node2D`), a script path
  (`"res://base.gd"`), or a preloaded script constant.

## Variables and annotations

```gdscript
signal died(by: Node)

enum State { IDLE, RUN, JUMP }

const MAX_HEALTH := 100
const GRAVITY: float = 980.0

static var instances: int = 0

@export var speed: float = 8.0
@export_range(0, 100, 1, "suffix:%") var health: int = 100
@export_enum("Idle", "Run", "Jump") var state: String = "Idle"
@export_group("Combat")
@export var damage: int = 10

var target: Node2D
var _cache: Dictionary[String, int] = {}
@onready var sprite: Sprite2D = $Sprite2D
@onready var label: Label = %Label
```

- An annotation starts with `@` and applies to the next declaration.
  `@export`, `@export_range`, `@export_enum`, `@export_group`,
  `@export_subgroup`, `@export_file`, `@export_dir`, `@export_node_path`,
  `@export_multiline`, `@export_color_no_alpha`, `@export_flags`,
  `@export_custom`, `@export_storage`, and `@export_tool_button` are in the
  4.8 annotation set.
- `@export` needs a type or an initializer: `@export var x: int` or
  `@export var x := 1`. A bare `@export var x` is rejected.
- `@onready` assignments run after the node enters the tree and before
  `_ready()`, so `$Child` and `%UniqueName` are valid there but not in
  `_init()`.
- Typed collections use `Array[int]`, `Dictionary[String, int]`, and typed
  packed arrays. A wrong arity such as `Array[int, String]` is a parse error.
- `:=` infers the type from the initializer; an explicit `: Type` wins when
  the initializer is ambiguous.
- `static var` is shared by every instance of the script.

## Functions

```gdscript
func take_damage(amount: int) -> void:
	health -= amount
	if health <= 0:
		died.emit(self)

func heal(amount: int = 10) -> int:
	health = mini(health + amount, MAX_HEALTH)
	return health

static func create() -> Player:
	return Player.new()

func log_all(...messages: Array) -> void:
	for message in messages:
		print(message)
```

- Annotate parameters and the return type (`-> void` when nothing returns).
- Default arguments come last. Varargs use `...name`.
- Lambdas are first-class: `var double := func(x: int) -> int: return x * 2`.
  Capture is by value at creation time; a lambda is a `Callable`.
- Inner classes are declared with `class Name:` and can extend a native class
  or another inner class.
- 4.8 also ships newer language features such as `@abstract`, `trait`, and
  `namespace`. Confirm their exact rules on the 4.8 GDScript reference before
  using them; do not guess the syntax.

## Control flow

```gdscript
var label := "hit" if health > 0 else "dead"   # 4.x ternary

match state:
	State.IDLE:
		idle()
	State.RUN, State.JUMP:
		animate()
	_:
		pass

for i in 3:                 # iterating an int repeats 3 times
	spawn(i)

for child in get_children():
	child.queue_free()

while not finished:
	step()
```

- The 4.x conditional expression is `value_if_true if condition else
  value_if_false`. The 3.x `cond ? a : b` form is gone.
- `match` supports literal, constant, array, dictionary, binding
  (`var x`), rest (`..`), and multiple patterns, plus `when` guards in recent
  4.x releases.
- `and`, `or`, `not` are preferred; `&&`, `||`, `!` still parse.
- Integer division truncates: `5 / 2 == 2`. Use `5.0 / 2` or `5 / 2.0` for a
  float result, and expect an `INTEGER_DIVISION` warning otherwise.

## Signals and Callables

```gdscript
signal died(by: Node)
signal health_changed(current: int, maximum: int)

func _ready() -> void:
	died.connect(_on_died)
	died.connect(_on_died_once, CONNECT_ONE_SHOT)
	$Button.pressed.connect(_on_pressed.bind(1))

func die(by: Node) -> void:
	died.emit(by)

func _on_died(by: Node) -> void:
	queue_free()

func _on_died_once(by: Node) -> void:
	print(by)

func _on_pressed(index: int) -> void:
	print(index)
```

- `signal_name.connect(callable, flags=0)`, `signal_name.emit(args)`,
  `signal_name.disconnect(callable)`, `signal_name.is_connected(callable)`.
- Useful flags: `CONNECT_ONE_SHOT`, `CONNECT_DEFERRED`, `CONNECT_PERSIST`,
  `CONNECT_REFERENCE_COUNTED`.
- A method reference such as `_on_died` is already a `Callable`. Build one
  explicitly with `Callable(self, "_on_died")`, add arguments with `.bind()`,
  drop them with `.unbind()`, invoke with `.call()` / `.call_deferred()`, or
  inspect with `.is_valid()` and `.get_method()`.
- The 3.x string form `connect("died", self, "_on_died")` still parses for the
  Object method but is not the 4.x idiom; write Callables.
- Emit only signals the script or an ancestor script declares. In Godot 4.x an
  undeclared `name.emit()` is a parse error, because `name` is an unknown
  identifier.

## Node access and lifetime

```gdscript
@onready var sprite: Sprite2D = $Sprite2D

func _ready() -> void:
	var node := get_node_or_null("Optional")
	if node != null and is_instance_valid(node):
		node.show()
	add_child(sprite.duplicate())
	some_node.call_deferred("add_child", child)
	await get_tree().process_frame
```

- `$Path/To/Node` is shorthand for `get_node("Path/To/Node")`; `%Name` reaches
  a node marked unique in the scene.
- `queue_free()` deletes at the end of the frame; `free()` deletes
  immediately and can crash callers that still hold the reference. Prefer
  `queue_free()`.
- `is_instance_valid(obj)` guards a reference that may have been freed.
- `call_deferred("method", args...)` and `set_deferred("property", value)`
  postpone work until the frame ends. `add_child` during physics or signal
  callbacks usually needs this.
- `await` can resume after the node is freed. After any `await`, re-check
  `is_instance_valid(self)` or `is_inside_tree()` before touching the node.
- `get_tree().process_frame`, `get_tree().physics_frame`,
  `tree_exiting`, and `tree_exited` are the 4.x lifecycle handles.

## Scenes

```gdscript
const Enemy := preload("res://enemy.tscn")

func spawn() -> void:
	var enemy := Enemy.instantiate()
	add_child(enemy)

func next_level() -> void:
	get_tree().change_scene_to_file("res://level2.tscn")
	get_tree().change_scene_to_packed(load("res://level2.tscn"))
```

- `PackedScene.instantiate(edit_state=0)` replaces 3.x `instance()`.
- `change_scene_to_file(path)` and `change_scene_to_packed(packed)` replace
  `change_scene()`. `reload_current_scene()` reloads the running scene.
- `preload` is resolved at parse time and needs a constant path; `load` is a
  runtime lookup that can return `null`.

## await and coroutines

```gdscript
func wait() -> void:
	await get_tree().create_timer(0.5).timeout
	await animation_player.animation_finished
	await some_coroutine()

func some_coroutine() -> void:
	await get_tree().process_frame
```

- `await` suspends the function until a signal fires or a coroutine finishes.
  A function that awaits is a coroutine; callers may await it in turn.
- `await` on a plain value parses in 4.8 but resumes immediately and is
  pointless. The checker reports `await` with no expression at all.
- `get_tree().create_timer(seconds).timeout` is the standard delay.
- `yield` no longer exists.

## Tween

```gdscript
func fade_out() -> void:
	var tween := create_tween()
	tween.set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	tween.tween_property(sprite, "modulate:a", 0.0, 0.4)
	tween.tween_callback(queue_free)
```

`Tween` is a `RefCounted` object in 4.x, not a node. Create it with
`create_tween()` on a `Node` or `SceneTree`, chain `tween_property`,
`tween_callback`, `tween_interval`, and `tween_method`, and control it with
`set_parallel`, `set_loops`, `pause`, `kill`, and the `finished` signal.

## Built-in types and packed arrays

```gdscript
var bytes := PackedByteArray()
var ints := PackedInt32Array([1, 2])
var strings := PackedStringArray(["a", "b"])
var colors := PackedColorArray()
var point := Vector2(1, 2)
var rotation := Quaternion()
var pose := Transform3D()
var key := &"player"          # StringName literal
var where := ^"Sprite2D"      # NodePath literal
```

- `Pool*Array` became `Packed*Array`; `Quat` became `Quaternion`;
  `Transform` became `Transform3D`; `Transform2D` keeps its name.
- `Vector2.lerp(to, weight)` replaces `linear_interpolate`; `move_toward`
  keeps its name.
- `StringName` is an interned name for engine APIs; `&"name"` builds one.
  `NodePath` uses `^"path"`.
- `String.chr(code)` and `ord("A")` are the 4.x string helpers. The bare
  `char(code)` global is no longer registered in 4.8; use `String.chr`.

## Files and directories

```gdscript
func save(path: String, text: String) -> void:
	var file := FileAccess.open(path, FileAccess.WRITE)
	if file == null:
		push_error(FileAccess.get_open_error())
		return
	file.store_string(text)

func load_text(path: String) -> String:
	if not FileAccess.file_exists(path):
		return ""
	var file := FileAccess.open(path, FileAccess.READ)
	return file.get_as_text() if file != null else ""

func list_files(dir_path: String) -> PackedStringArray:
	var out := PackedStringArray()
	var dir := DirAccess.open(dir_path)
	if dir == null:
		return out
	dir.list_dir_begin()
	var entry := dir.get_next()
	while entry != "":
		if not dir.current_is_dir():
			out.append(entry)
		entry = dir.get_next()
	dir.list_dir_end()
	return out
```

- `FileAccess` replaces `File`; `DirAccess` replaces `Directory`.
- `FileAccess.open` returns `null` on failure; read `FileAccess.get_open_error()`
  for the error code.
- `JSON.stringify` and `JSON.parse_string` are the 4.x JSON helpers.

## Process and input toggles

```gdscript
func _ready() -> void:
	set_process(false)
	set_physics_process(true)
	set_process_input(false)
	set_process_unhandled_input(true)

func _physics_process(delta: float) -> void:
	step(delta)
```

- The engine enables a callback when the script defines it. Toggle with
  `set_process*`; never call the virtual yourself.
- 4.x adds `set_process_shortcut_input` and `set_process_unhandled_key_input`.
- Pause behavior uses `process_mode` with `PROCESS_MODE_INHERIT` (default),
  `PROCESS_MODE_PAUSABLE`, `PROCESS_MODE_WHEN_PAUSED`, `PROCESS_MODE_ALWAYS`,
  and `PROCESS_MODE_DISABLED`. The 3.x `pause_mode` property is gone.

## Physics in 4.x

```gdscript
extends CharacterBody2D

@export var speed: float = 200.0
@export var gravity: float = 980.0

func _physics_process(delta: float) -> void:
	velocity.y += gravity * delta
	var direction := Input.get_axis("left", "right")
	velocity.x = direction * speed
	move_and_slide()
	if is_on_floor():
		velocity.y = 0.0
```

- `CharacterBody2D`/`CharacterBody3D` replace `KinematicBody*`. The body owns
  a `velocity` property; `move_and_slide()` takes no arguments, updates
  `velocity` in place, and returns whether it collided.
- `is_on_floor()`, `is_on_wall()`, `is_on_ceiling()`, and
  `get_slide_collision_count()` inspect the last slide.
- `move_and_collide(motion)` returns a `KinematicCollision2D`/`3D` or `null`.
- `RigidBody2D._integrate_forces(state: PhysicsDirectBodyState2D)` replaces
  the 3.x untyped state.

## Common 4.x pitfalls

- Writing `._ready()` instead of `super._ready()`. The 3.x base-call syntax is
  gone.
- Calling `super._ready()` when no ancestor script defines `_ready`: the
  parser fails even though `Node._ready` exists.
- Calling `super._notification(what)` when an ancestor script defines
  `_notification`: the engine already calls every level, so the base handler
  runs twice.
- Re-calling `_process`/`_physics_process` from the same override. Use
  `set_process`/`set_physics_process`.
- Forgetting `@` on annotations (`export`, `onready`, `tool`), or putting
  `@tool` after `extends`.
- Connecting with the 3.x string form instead of Callables.
- `queue_free()` then reading the node in the same frame; use
  `is_instance_valid`, and re-check after `await`.
- `move_and_slide(velocity)` from 3.x; assign `velocity` and call it with no
  arguments.
- Using `Spatial`, `KinematicBody`, `File`, `Directory`, `PoolStringArray`,
  `Transform`, `Quat`, or `instance()` in 4.x code.
- Ignoring an `@onready` node that does not exist: `$Missing` errors at ready.
  Use `get_node_or_null` when the node is optional.

## Verification

After writing, confirm each engine symbol in the 4.8 class reference
(`https://docs.godotengine.org/en/4.8/classes/`) or the bundled
`api-4.8.json`, then run the deterministic checker and the 4.8 parser or a
headless project run. A script that "looks like 4.x" is not evidence that it
parses.
