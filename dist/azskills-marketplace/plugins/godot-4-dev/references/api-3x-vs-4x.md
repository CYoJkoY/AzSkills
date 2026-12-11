# Godot 3.x and 4.x symbol map

Reference for the `godot-4-dev` skill. The left column is the Godot 3.x form
that must never appear in a 4.x project. The right column is the Godot 4.7
form, checked against the official 4.7 class reference
(`https://docs.godotengine.org/en/4.7/classes/`) and the bundled
`api-4.7.2.json` snapshot. For the 3.x side of the same map, see the
`godot-3-dev` skill's `api-3x-vs-4x.md`.

## Classes renamed in 4.x

| 3.x name (not in 4.x) | 4.7 name | Notes |
| :--- | :--- | :--- |
| `Spatial` | `Node3D` | 3D transform base class |
| `MeshInstance` | `MeshInstance3D` | |
| `Camera` | `Camera3D` | |
| `RigidBody` | `RigidBody3D` | `_integrate_forces(state: PhysicsDirectBodyState3D)` |
| `KinematicBody` | `CharacterBody3D` | Different movement API |
| `KinematicBody2D` | `CharacterBody2D` | Different movement API |
| `Area` | `Area3D` | |
| `RayCast` | `RayCast3D` | |
| `CollisionShape` | `CollisionShape3D` | |
| `CollisionPolygon` | `CollisionPolygon3D` | |
| `Position3D` | `Marker3D` | |
| `Light` | `Light3D` | `OmniLight3D`, `SpotLight3D`, `DirectionalLight3D` |
| `SpatialMaterial` | `StandardMaterial3D` | |
| `File` | `FileAccess` | Static `open`, `file_exists`, `get_open_error` |
| `Directory` | `DirAccess` | Static `open`, `list_dir_begin`, `get_next` |
| `PoolByteArray` and the other `Pool*Array` | `PackedByteArray` and the other `Packed*Array` | |
| `Quat` | `Quaternion` | |
| `Transform` | `Transform3D` | `Transform2D` keeps its name |
| `FuncRef` | `Callable` | Lambdas are Callables too |
| `YSort` | `Node2D.y_sort_enabled` | The node type was removed |
| `AnimationTreePlayer` | `AnimationTree` | |
| `DynamicFont`/`DynamicFontData` | `FontFile`/`Font` | System fonts via `SystemFont` |
| `StreamTexture` | `CompressedTexture2D` | |
| `OpenSimplexNoise` | `FastNoiseLite` | |
| `GradientTexture` | `GradientTexture1D`/`2D` | |
| `NoiseTexture` | `NoiseTexture2D`/`3D` | |
| `ViewportTexture` | `ViewportTexture` | Kept, but assigned through `viewport.get_texture()` |

2D classes mostly keep their names, but their methods and properties changed;
check each call against the 4.7 page rather than copying a 3.x snippet.

## Methods, properties, and syntax renamed in 4.x

| 3.x form (not in 4.x) | 4.7 form | Notes |
| :--- | :--- | :--- |
| `packed_scene.instance()` | `packed_scene.instantiate()` | |
| `yield(obj, "signal")` | `await obj.signal` | |
| `connect("sig", self, "method")` | `sig.connect(method)` or `connect("sig", Callable(self, "method"))` | |
| `disconnect("sig", self, "method")` | `sig.disconnect(method)` | |
| `is_connected("sig", self, "method")` | `sig.is_connected(method)` | |
| `emit_signal("sig", args)` | `sig.emit(args)` | `emit_signal` still exists on `Object` |
| `get_tree().change_scene(path)` | `get_tree().change_scene_to_file(path)` | Or `change_scene_to_packed(packed)` |
| `tool` | `@tool` | First statement |
| `onready` | `@onready` | |
| `export(type)` | `@export` plus `@export_range`, `@export_enum`, ... | |
| `setget setter, getter` | `var x: int: set = _set_x, get = _get_x` | |
| `master`/`puppet`/`remote`/`remotesync` | `@rpc("authority"...)` and the other `@rpc` modes | |
| `pause_mode` | `process_mode` | `PROCESS_MODE_*` constants |
| `Vector2.linear_interpolate(to, w)` | `Vector2.lerp(to, w)` | `move_toward` unchanged |
| `rand_range(a, b)` | `randf_range(a, b)` or `randi_range(a, b)` | |
| `OS.window_size = v` | `DisplayServer.window_set_size(v)` and `get_window().size` | |
| `OS.get_screen_size()` | `DisplayServer.screen_get_size()` | |
| `rect_size`/`rect_min_size`/`rect_position` | `size`/`custom_minimum_size`/`position` | Control layout uses offsets |
| `margin_*` | `offset_*` | Control anchors and offsets |
| `cond ? a : b` | `a if cond else b` | |
| `Array[int]` absent | `Array[int]`, `Dictionary[K, V]` | Typed collections are 4.x |

## Call signatures that changed

The name alone is not enough; the argument list changed as well.

```gdscript
# Godot 3.x: velocity is an argument and the resolved velocity comes back.
extends KinematicBody
var velocity = Vector3.ZERO
func _physics_process(delta):
	velocity.y -= 9.8 * delta
	velocity = move_and_slide(velocity, Vector3.UP)
	if is_on_floor():
		velocity.y = 0.0
```

```gdscript
# Godot 4.7: the body owns velocity; move_and_slide() takes no arguments.
extends CharacterBody3D
func _physics_process(delta: float) -> void:
	velocity.y -= 9.8 * delta
	move_and_slide()
	if is_on_floor():
		velocity.y = 0.0
```

`move_and_slide()` returns a `bool` in 4.x, not the velocity. Assigning its
result to `velocity` destroys the body's motion; the checker reports
`MOVE_AND_SLIDE_RESULT`. `move_and_slide_with_snap` also lost its velocity
argument; set `floor_snap_length` instead.

```gdscript
# Godot 3.x signal and connection
signal died(by)
func _ready():
	connect("died", self, "_on_died")
func die(by):
	emit_signal("died", by)
```

```gdscript
# Godot 4.7
signal died(by: Node)
func _ready() -> void:
	died.connect(_on_died)
func die(by: Node) -> void:
	died.emit(by)
func _on_died(by: Node) -> void:
	queue_free()
```

## Not actually 4.x-only

Do not flag these as 3.x leftovers; they exist in 4.7 too:

- `emit_signal("name", args)` on `Object`, `is_instance_valid`,
  `call_deferred`, `set_deferred`, `get_node_or_null`, `queue_free`.
- `class_name`, `enum`, `match`, `const`, default arguments, inner classes.
- `Vector2.move_toward`, `Vector2.direction_to`, `Array.shuffle`.
- `Input.get_axis`, `Input.get_vector`, `Input.is_action_pressed`.
- `FileAccess`-independent `preload` and `load`.

## Verification procedure

For every symbol the script touches:

1. Open the class page under `https://docs.godotengine.org/en/4.7/classes/`
   and confirm the method, property, or signal exists with that argument
   list.
2. When the page is ambiguous, check the class entry in
   `api-4.7.2.json` (generated from `4.7.2-stable`) and the 4.7.2 source.
3. Confirm the symbol in the editor's built-in class reference or through
   autocompletion on a typed variable.
4. Record the result in the symbol-audit table. An unverified symbol is
   reported as unverified, not silently shipped.

Anything that only resolves against Godot 3.x documentation is a defect in a
4.x deliverable, even when the code would run in 3.x.
