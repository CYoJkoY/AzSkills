---
name: godot-4-dev
description: Write, review, and port Godot 4.x (4.8) GDScript and scenes with super-call discipline on engine-dispatched virtuals, typed GDScript, annotations, await, Callable connections, and verified 4.8 symbols.
---

# Godot 4 Dev

Turn a Godot 4.x request into 4.8-valid GDScript, a scene or node change, or a
ranked review of existing 4.x code. This skill owns Godot 4.x virtual-callback
dispatch and `super` rules, the Godot 4.8 class-reference surface, typed
GDScript, annotations, `await` and Callable idioms, and node lifetime. It also
owns the 4.x script layout described in the references. It does not write
Godot 3.x code, produce art, or write store pages.

## Contract

- Use when: a task writes, fixes, reviews, or ports GDScript, scenes, or nodes for a Godot 4.x project, or the request names Godot 4, Godot 4.8, or GDScript in a 4.x context.
- Do not use when: the project is Godot 3.x, or the task is engine-agnostic architecture, game art, or store copy.
- Owns: `super` discipline on engine-dispatched virtuals, the 4.8 API surface, typed GDScript, annotations, `await`, Callables, node or scene lifetime, and script layout.
- Inputs: target engine version, script and base-script paths, scene files, parser or console errors, and the official 4.8 class reference.
- Outputs: pasteable GDScript plus a verification table naming every virtual override, every `super` call, every engine symbol touched, and every typed declaration.
- Compose with: none. This skill is self-contained; if broader code-quality rules or node ownership boundaries are in scope, say so explicitly instead of depending on another plugin.
- Gates: no `super._virtual()` call unless an ancestor script defines the callback; every engine symbol exists in the 4.8 class reference; no Godot 3.x class name, keyword, or untyped `export(...)`; every exported variable is typed; signal connections pass Callables; every function you write is lowercase snake_case.

## Modes

| Mode | Use when | Workflow | Output |
| :--- | :--- | :--- | :--- |
| `script` | New or changed GDScript inside a Godot 4.x project | Pin version, classify virtuals and super calls, write typed code, verify symbols | Script and verification table |
| `review` | Existing 4.x scripts need a defect pass | Parse overrides and super calls, hunt 3.x leftovers and untyped code, rank by runtime risk | Findings with exact locations and patches |
| `port` | 3.x code or 3.x-style guidance must become 4.x | Map each symbol to its 4.x form, rewrite, verify | Ported script and mapping table |

## Workflow

### 1. Pin the engine version first

Inspect `project.godot`, nearby scripts and scenes, and repository instructions
before editing. Establish Godot 4.x before writing a line:

```text
project.godot        config_version=5 is a Godot 4.x project; 4 is Godot 3.x
res://*.tscn         Godot 4.x scenes use Node3D, CharacterBody2D, and the 4.x names
project-runtime      must verify 4.x; never change or install an engine to match the checker
```

Before runtime verification, call `godot_settings_read` and use the matching executable setting when it is non-empty. A blank setting means that engine generation is not currently needed: do static checks only, and never search PATH, the registry, or the disk for an engine. The runner quotes the configured executable and verifies its reported version before launch. Never download or install Godot, an SDK, or a toolchain to satisfy this task. If the configured executable is unusable, continue with static checks and report runtime verification as unavailable; do not substitute another executable. Configure engine paths in the Godot Dev
plugin settings page.

Project execution is hard-locked: invoke `node "<plugin-root>/scripts/project-runtime.mjs"
--project "<project-root>" -- --headless --quit` (replace engine arguments as
needed). The runner reads `project.godot`, binds `--path` and working directory
to that project, selects only `godot_4_executable` (a blank setting means no runtime work), and verifies the executable reports Godot 4.x
before launch. Never invoke a Godot binary directly; the plugin's PreToolUse
guard denies direct engine commands. A Godot 3 executable is never a fallback,
even if the Godot 4 executable is missing or invalid.

If the project is 3.x, stop and say so. Never mix 3.x and 4.x guidance in one
answer. When the user gives no version and the code shows no marker, ask once.

### 2. Treat the official 4.8 documentation as the only API authority

Check symbols against `https://docs.godotengine.org/en/4.8/classes/` and the
editor's built-in class reference. A Godot 3.x manual page or a 3.x snippet is
not evidence that a symbol exists in 4.8. Every engine symbol you use must be
traceable to a 4.8 page or the `4.8-stable` source tree. The bundled
`references/godot-4x/api-4.8.json` snapshot is generated from that source and names its
version. When upgrading a project from 4.7, the official
[4.7 to 4.8 migration guide](https://docs.godotengine.org/en/4.8/tutorials/migrating/upgrading_to_godot_4.8.html)
lists the breaking changes; the checker's index is the mechanical cross-check.

### 3. Classify every virtual and every super call

List the callbacks the script overrides. In Godot 4.x, `_ready`, `_process`,
`_physics_process`, the input callbacks, and the other script virtuals run only
at the most-derived script level unless the override calls `super`. `_init`,
`_enter_tree`, and `_exit_tree` follow the same single-level rule, while
`_notification` is dispatched at every level by the engine.

```gdscript
extends "res://enemy.gd"

func _ready() -> void:
    super._ready()          # OK: enemy.gd defines _ready
    print("boss ready")

func _process(delta: float) -> void:
    super._process(delta)   # OK: enemy.gd defines _process
    apply_boss_aura(delta)
```

Calling `super._ready()` when no ancestor *script* defines `_ready` is a parse
error, even though the native `Node._ready` exists. Read
[virtual callbacks](../../references/godot-4x/virtual-callbacks.md) before writing any
override or `super` call.

### 4. Write GDScript 4.x, not GDScript 3.x

Use typed declarations, annotations, `await`, Callables, and the 4.x class
names.

```gdscript
@tool
class_name Boss
extends CharacterBody2D

signal died(by: Node)

@export var speed: float = 8.0
@export_range(0, 100) var health: int = 100
@onready var sprite: Sprite2D = $Sprite2D

var target: Node2D

func _ready() -> void:
    died.connect(_on_died)

func _physics_process(delta: float) -> void:
    velocity = velocity.move_toward(Vector2.ZERO, speed * delta)
    move_and_slide()

func wait_one_second() -> void:
    await get_tree().create_timer(1.0).timeout

func _on_died(by: Node) -> void:
    queue_free()
```

Never emit `tool`, `onready`, `export(type)`, `setget`, `yield`, `connect("x",
self, "y")`, `Pool*Array`, `File`, or `Spatial`-style names. Read
[GDScript 4.x](../../references/godot-4x/gdscript-4x.md) for the working syntax set.

### 5. Port 3.x symbols with the mapping table

In `port` mode, walk the input line by line and replace each symbol with its 4.8
form from [the 3.x and 4.x map](../../references/godot-4x/api-3x-vs-4x.md). Keep a
mapping row per change, including call-signature changes such as
`move_and_slide()` taking no arguments and returning a bool in 4.x.

### 6. Keep the script readable

Follow [script layout](../../references/godot-4x/script-layout.md): engine and base-script
entries first, then the helpers they call, then public methods, then signal
handlers. Unlike the 3.x mod layout, the 4.x layout is a guideline without
mandatory divider lines unless the project itself adopts them.

### 7. Verify mechanically

Before returning code, run the bundled deterministic checker against the
project:

```text
node "<plugin-root>/scripts/check-godot-4x.ts" --root "<project>" --api "<plugin-root>/references/godot-4x/api-4.8.json" --json
```

The checker uses an official Godot 4.8 API snapshot and catches `super` calls
on callbacks no ancestor script defines, 3.x syntax and symbols, annotation
misuse, untyped exports, non-Callable connections, typed-collection mistakes,
scene format drift, unknown scene node types, missing resource paths, and
inherited method and signal names. Every project script and scene participates
in the symbol index; `--files` only selects which files report findings, and
`--overlay` substitutes proposed contents so a write can be checked against the
real project. Treat a nonzero exit code as blocking.

After each coherent group of edits, run it with the real project as `--root`.
After a deletion, rename, inheritance, autoload, or resource-path change, run
the whole project. Record pre-existing findings separately from introduced ones;
fix introduced errors and review warnings without weakening the checker. Then
run the Godot 4.x parser or project with the version established in step 1,
checking its output as well as its exit code.

The checker is static evidence, not a runtime proof: call signatures, dynamic
members, resources, and runtime behavior still need the project or the editor
script parser, and the real result must be reported.

### 8. Report the evidence

Return the script plus the verification table from the output contract below.
Name each virtual override and whether it calls `super`, and each engine symbol
with the 4.8 page or source that proves it exists. List anything you could not
verify.

## Godot 4.8 API discipline

- The target is Godot 4.8. `project.godot` `config_version=5` marks 4.x projects.
- Process callbacks are enabled automatically when the script defines them; use
  `set_process`, `set_physics_process`, and the input toggles only to switch them
  off.
- Signals are Callables: `sig.connect(_on_sig)`, `sig.emit(args)`,
  `sig.is_connected(_on_sig)`.
- Exports are annotations and should be typed: `@export var speed: float = 8.0`.
- `await` replaces `yield`: `await sig`, `await get_tree().create_timer(s).timeout`.
- Physics bodies use `CharacterBody2D`/`CharacterBody3D` with a `velocity`
  property, `move_and_slide()` taking no arguments, and `is_on_floor()`.
- Scenes are created with `PackedScene.instantiate()` and changed with
  `get_tree().change_scene_to_file(path)` or `change_scene_to_packed(scene)`.
- 4.8 changes to watch when upgrading from 4.7: `AnimationNodeBlendSpace2D.triangles`
  and the undocumented `Node3D._enter_world`/`_exit_world` callbacks are removed
  (use `NOTIFICATION_ENTER_WORLD`/`NOTIFICATION_EXIT_WORLD`); `ScriptEditor`
  now inherits `EditorDock`; `Image.compress` takes a `profile` instead of
  `astc_format`; a script may not extend its own inner class. A project upgraded
  from 4.7 must be re-checked, not assumed clean.

## Quality gates

- [ ] The project major is established from `project.godot`; runtime checks use `scripts/project-runtime.mjs`, which binds the project root and verifies the matching Godot 4.x executable.
- [ ] Direct Godot executable invocation is blocked by the PreToolUse guard; Godot 3 is never used on a Godot 4 project.
- [ ] No Godot engine, SDK, or toolchain was downloaded or installed for the task; unavailable local runtime verification is reported while static checks continue.
- [ ] Every `super._virtual()` call has an ancestor script definition.
- [ ] Every single-level callback that overrides base work calls `super` once.
- [ ] The bundled Godot 4.8 checker was run; its command, exit code, errors, warnings, and unverified items are reported.
- [ ] Every engine symbol used resolves in the official Godot 4.8 class reference or the `4.8-stable` source tree.
- [ ] No Godot 3.x class name, keyword, `export(...)`, `yield`, or 3.x `connect` form appears in the output.
- [ ] Every exported variable has a type or an initializer.
- [ ] Signal connections pass Callables.
- [ ] Node access, `queue_free`, `is_instance_valid`, and `call_deferred` respect 4.x lifetimes.
- [ ] Every function you write is lowercase snake_case, and every native override keeps its base name.
- [ ] The script was actually parsed or the project actually run, and the result is reported.
- [ ] Every unverified symbol or assumption is listed instead of being presented as fact.

## Output contract

```text
Engine version and evidence:
Scripts or diffs:
Virtual and super audit:
  callback | runs at every level? | super called? | ancestor script defines it? | why it is safe
Typing audit:
  declaration | type or initializer | annotation
Symbol audit:
  symbol | 4.8 source | why it is the 4.x form
Port mapping (port mode only):
  original 3.x form | replacement 4.x form | call-signature change
Verification run:
Mechanical check: command | exit code | errors | warnings
Unverified items:
```

For `review`, lead with the verdict and rank findings by runtime risk, each with
the exact file, line, and corrected code. Never hand back a rewrite without the
audit tables that justify it.

## References

- [GDScript 4.x](../../references/godot-4x/gdscript-4x.md)
- [Virtual callbacks and super](../../references/godot-4x/virtual-callbacks.md)
- [3.x and 4.x symbol map](../../references/godot-4x/api-3x-vs-4x.md)
- [Mechanical check](../../references/godot-4x/mechanical-check.md)
- [Script layout](../../references/godot-4x/script-layout.md)
- [Godot 4.8 class reference](https://docs.godotengine.org/en/4.8/classes/)
- [Godot 4.7 to 4.8 migration guide](https://docs.godotengine.org/en/4.8/tutorials/migrating/upgrading_to_godot_4.8.html)
