# Godot 4.x mechanical check (4.8)

Use the checker before returning or accepting any Godot 4.x code change. It
targets Godot 4.8 and validates symbols against the bundled 4.8 API snapshot:

```text
node "<plugin-root>/scripts/check-godot-4x.ts" --root "<project>" --api "<plugin-root>/references/godot-4x/api-4.8.json" --json
```

The bundled `api-4.8.json` is the default when `--api` is omitted.

## Options

- `--root <directory>` selects the project root. It defaults to the current directory.
- `--api <file>` selects the API index. It defaults to the bundled 4.8 snapshot.
- `--overlay <directory>` supplies proposed contents at paths relative to
  `--root`, replacing the on-disk file. The directory must sit outside the
  project.
- `--files a.gd,b.tscn` limits which files may report findings. Every Godot
  file under `--root` and `--overlay` still participates in the symbol index,
  so inheritance and path checks keep the whole project as context.
- `--json` emits machine-readable errors, warnings, checked files, verified
  symbols, and limitations.
- `--strict` promotes warnings to errors for review or release gates.
- `--self-test` runs the embedded clean and regression fixtures.

Exit code `0` means no errors, `1` means findings blocked the check, and `2`
means invalid arguments, missing files, or an unusable API index.

Files under `addons/` participate in the symbol index but are not reported
unless named explicitly with `--files`.

## Coverage

The checker validates `project.godot`, GDScript, and `tscn`/`escn` scenes
against the official Godot 4.8 API snapshot.

Project checks: `config_version=5` for 4.x (`GODOT3_PROJECT` for `4`), known
project settings (`UNKNOWN_PROJECT_SETTING`, with project-defined namespaces
such as `autoload`, `input`, `editor_plugins`, `shader_globals`, and `remap`
exempted), 3.x setting names (`GODOT3_PROJECT_SETTING`), and autoload paths
that point at missing scripts or scenes (`MISSING_AUTOLOAD_PATH`).

Script structure: mixed tabs and spaces (`MIXED_INDENTATION`), a statement
before `extends` (`EXTENDS_NOT_FIRST`), `@tool` after `extends`
(`TOOL_AFTER_EXTENDS`), annotations inside a function body
(`ANNOTATION_IN_FUNCTION`), duplicate top-level functions
(`DUPLICATE_FUNCTION`), a `class_name` that hides a native class
(`CLASS_HIDES_NATIVE`), and `await` with no expression
(`AWAIT_WITHOUT_EXPRESSION`).

Super and dispatch: a `super` call outside a function
(`SUPER_OUTSIDE_FUNCTION`), `super` in a static function
(`SUPER_IN_STATIC`), `super._virtual()` with no ancestor script definition
(`SUPER_VIRTUAL`), `super.name()` that no base class declares
(`SUPER_UNKNOWN`), `super` on a native method that no script overrides
(`SUPER_NATIVE_METHOD`, a warning), and a single-level callback override that
skips `super` when an ancestor defines it (`MISSING_SUPER_INIT`, a warning,
promoted by `--strict`). The single-level set is `_init`, `_enter_tree`,
`_exit_tree`, `_ready`, `_process`, and `_physics_process`; `_notification` is
not in it because the engine calls every level.

3.x leftovers: `tool`, `onready`, `export(...)`, `setget`, `yield`, `master`
and the other RPC keywords, `._ready()`-style base calls, `?:` ternary,
`Pool*Array`, `Quat`, `Transform`, `Spatial`, `KinematicBody*`, `File`,
`Directory`, and other removed classes (`GODOT3_CLASS`, `GODOT3_TYPE`),
removed globals such as `rand_range` (`GODOT3_GLOBAL`), removed methods such as
`update()` (`GODOT3_METHOD`), and deprecated-but-parsing methods such as
`change_scene()` and `instance()` (`GODOT3_RUNTIME_METHOD`, a warning promoted
by `--strict`).

Typing and annotations: `@export` without a type or initializer
(`EXPORT_WITHOUT_TYPE`), an unrecognized annotation (`UNKNOWN_ANNOTATION`),
wrong typed-collection arity (`TYPED_ARRAY_ARITY`, `TYPED_DICTIONARY_ARITY`),
and an unknown element type (`UNKNOWN_TYPE`).

Signals and calls: the 3.x string `connect()` form (`GODOT3_CONNECT`), a
Callable connection target that this script does not declare
(`UNKNOWN_SIGNAL_TARGET`), an emitted signal that no script in the chain
declares (`UNDECLARED_SIGNAL`), unknown global functions
(`UNKNOWN_GLOBAL_FUNCTION`), unknown methods on engine classes
(`UNKNOWN_METHOD`), unknown static methods (`UNKNOWN_STATIC_METHOD`), and
`move_and_slide(velocity)` (`MOVE_AND_SLIDE_ARGUMENTS`) or assigning its
bool result back to `velocity` (`MOVE_AND_SLIDE_RESULT`, a warning).

Paths and scenes: a missing `extends` target (`MISSING_EXTENDS_PATH`), a
missing `preload` target (`MISSING_PRELOAD_PATH`), a missing literal `load()`
target (`MISSING_LOAD_PATH`), a scene script path that does not exist
(`MISSING_SCENE_SCRIPT_PATH`), a scene without the `[gd_scene ... format=3]`
header (`MISSING_SCENE_HEADER`), a 3.x `format=2` scene
(`WRONG_SCENE_FORMAT`), an unknown scene node type (`UNKNOWN_SCENE_NODE`), and
an unknown base class (`UNKNOWN_BASE_CLASS`).

Inherited methods and signals resolve through the script chain and the engine
base classes, so `super` and method calls are checked against what the class
actually inherits, not just what this file declares.

## Self-test

The checker ships with 45 fixtures that assert clean 4.x code passes and known
3.x or regression cases fail:

```text
node plugins/godot-dev/scripts/check-godot-4x.ts --self-test
```

## API snapshot

The bundled index is generated from the official `4.8-stable` Godot source:

```text
https://github.com/godotengine/godot/tree/4.8-stable/doc/classes
https://github.com/godotengine/godot/tree/4.8-stable/modules/gdscript
```

It records `engineVersion: "4.8"`, `ref: "4.8-stable"`, and the source
commit `6b1d9928daae3867beddb1110a99468b4b09cf34`, and covers 1112 classes,
37 built-in types, 40 keywords, 36 annotations, and 14 built-in functions.
The keyword, annotation, and utility-function lists are parsed from the
`4.8-stable` `modules/gdscript` sources, not carried over from an older release.
Regenerate it with `node plugins/godot-dev/scripts/build-api-index-4x.ts` when
the snapshot is intentionally refreshed, then update the version in this
document and in `SKILL.md`.

The index is reference data, not a replacement for the engine. It does not
contain call signatures, so argument-count mistakes still need the parser.

## Limits

Static checking cannot prove runtime semantics, overloaded call signatures,
dynamic member access through `get()`/`call()`/dictionaries, signal connection
targets reached at runtime, exported value ranges, autoload availability,
project loading, physics behavior, `tres`/`res`/shader/audio resources, or
whether the project actually loads. `.gd` paths are only checked for
existence, not for the classes they define or the runtime state they produce.
An unknown class may also be a project-defined class or an add-on class.
Review warnings and use `--strict` when those warnings must block delivery.

## When to run it

No Codex hook runs this checker for you. Treat it as part of every Godot 4.x
edit workflow:

- Run it after a coherent group of edits, not after each individual patch, so
  the overlay or working tree reflects a complete change.
- Run it project-wide after deleting, renaming, or moving scripts, scenes, or
  resources, because missing-path findings only appear when the whole project
  is indexed.
- Run it again on the final revision before delivery, with `--strict` when
  warnings must block.
- Fix errors before continuing. A passing check is not proof that the project
  runs; the final gate below remains mandatory.

Still prefer `apply_patch` for edits so the diff is reviewable. A shell command
can write Godot content from inside a generated program or a path assembled at
runtime, and no static inspection can see that content; the explicit check is
what catches it.

## Final gate

Project-specific engine commands must go through the Godot Dev runtime lock:

```text
node "<plugin-root>/scripts/project-runtime.mjs" --project "<project>" -- --headless --quit
```

The runner detects `config_version=5`, binds `--path` and the working directory
to the project, and uses only `godot_4_executable` (or an already-installed
`godot` from `PATH` when that setting is blank). It checks the executable's
reported major version before launch and never falls back to Godot 3. The
PreToolUse hook denies direct Godot executable calls.

After the static check passes, use the project-runtime command above to run the
actual Godot 4.x parser or a headless project check. The runner reads the engine
settings, never downloads or installs Godot, and reports an unavailable runtime
when the matching local executable is absent or invalid. Keep this separate
from the static-check result and report the exact command, output, and remaining
unverified items.

For a script check, pass its engine arguments after `--`, for example
`-- --headless --script res://run_check.gd`.
