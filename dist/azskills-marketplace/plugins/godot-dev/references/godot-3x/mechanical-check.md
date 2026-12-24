# Godot 3.x Mechanical Check

Use the checker before returning or accepting any Godot 3.x code change:

```text
node "<plugin-root>/scripts/check-godot-3x.ts" --root "<project>" --api "<plugin-root>/references/godot-3x/api-3.6.json" --json
```

## Options

- `--root <directory>` selects the project root. It defaults to the current directory.
- `--api <file>` selects the API index. It defaults to the bundled 3.6 snapshot.
- `--overlay <directory>` supplies proposed contents at paths relative to
  `--root`, replacing the on-disk file. The directory must sit outside the
  project.
- `--files a.gd,b.tscn` limits which files may report findings. Every Godot
  file under `--root` and `--overlay` still participates in the symbol index,
  so inheritance and path checks keep the whole project as context.
- `--json` emits machine-readable errors, warnings, checked files, and limitations.
- `--strict` promotes warnings to errors for review or release gates.
- `--mod <name>` checks the mod layout for reported scripts using the prefixes
  derived from the mod name, such as `MoreStatsContainer`.
- `--mod-prefixes <extension,method>` overrides both derived prefixes when
  used with `--mod`; for example, `--mod QualityOfLife --mod-prefixes qolx,ql`.
- `--layout` checks the standalone layout. For scripts without existing layout
  comments, `--mod` takes precedence if both options are passed. Use separate
  `--files` lists for each layout or mod prefix pair.
- `--self-test` runs the embedded clean and regression fixtures.

Exit code `0` means no errors, `1` means findings blocked the check, and `2`
means invalid arguments, missing files, or an unusable API index.

Files under `addons/` participate in the symbol index but are not reported
unless named explicitly with `--files`.

## Coverage

The checker validates `project.godot`, GDScript, and `tscn`/`escn` scenes. It
uses the official Godot 3.6 class and method snapshot to check class names,
methods, built-in functions, project settings, scene node types, and scene
format. It also catches common 4.x syntax and symbols, re-called engine
virtuals, and dropped `move_and_slide()` results.

Structural checks cover mixed or space-indented blocks in a tab-indented file,
`export`/`onready` inside a function body, an `extends` line that appears after
another statement, duplicate function definitions, `connect()` targets that do
not exist on `self`, and `emit_signal()` names that this script never declares.
Project settings are matched against the 3.6 reference, with project-defined
namespaces such as `autoload` and `input` exempted.

Symbol context covers `class_name`, top-level methods, signals, `extends`,
`preload` aliases, autoloads, and the resolved inheritance chain, including
engine base classes. Inherited methods and signals resolve through that chain,
and a missing `extends` or `preload` path reports `MISSING_EXTENDS_PATH` or
`MISSING_PRELOAD_PATH`. Scene `ext_resource` script paths report
`MISSING_SCENE_SCRIPT_PATH`, and literal resource paths passed to the global
`load()` or `ResourceLoader.load()` report `MISSING_LOAD_PATH` for `.gd`,
`.tscn`, and `.escn` targets. `object.load()` is not a resource lookup and is
left alone. An `[autoload]` entry whose literal `res://` path names a missing
`.gd`, `.tscn`, or `.escn` reports `MISSING_AUTOLOAD_PATH`.

Symbol checks cover the Godot 4.x renames that have no 3.6 equivalent, including
annotations, `await`, `Callable`, `StringName`, `Packed*Array`, typed
collections, `super`, `.emit()`, `instantiate()`, `queue_redraw()`, value
`.lerp()`, renamed 2D and 3D node classes, and the 4.x singletons
(`RenderingServer`, `PhysicsServer2D`/`3D`, `TextServer`, `WorkerThreadPool`).
Names that a project could legitimately reuse, such as `get_window()` or
`is_editor_hint()`, are reported as warnings instead of errors.

Use `--mod <Name>` to check mod layout without adding source comments. Checked
scripts must keep their functions in the four sections from
[script layout](script-layout.md): Extensions, Custom,
Methods, then Signals, each introduced by its divider line. The divider is
`#`, 42 U+2550 bars, the label, 42 bars, `#`; a function must sit under the
divider of the section its name classifies to. The checker derives `<ext>_`,
`<method>_`, and `<method>_on_` from the name unless custom prefixes are passed,
and reports:

- `MOD_SECTION_MISSING` when a checked script has functions but no canonical
  divider.
- `MOD_SECTION_PLACEMENT` when a function sits under the wrong divider or
  before the first one.
- `MOD_SECTION_ORDER` when the canonical dividers are out of order or repeated.
- `MOD_SECTION_FORMAT` when a divider-like comment is not the canonical line,
  for example 41 bars or a lowercase label.
- `MOD_SECTION_EXTRA` (warning) when a non-canonical divider follows a
  canonical section, or when a banner other than `Variables`/`Setters` sits
  above Extensions.
- `MOD_FUNCTION_ORDER` when a section's function appears after a later
  section's function, `MOD_FUNCTION_NAME` when a prefixed function is not
  lowercase snake_case.

`Variables` and `Setters` dividers may sit above Extensions; they are
declaration scopes, so a setter body under `Setters` is not placement-checked
and does not advance the section order. Any other banner above Extensions is
reported, and a function under it has no section. The layout check reads
top-level functions and column-0 dividers; an inner class keeps its own indented
dividers and is not checked. Marker-free scripts are not checked for layout
unless `--layout` or `--mod` is passed.

A standalone script is checked with `--layout`. It
has no prefixes, so the checker decides only the two ends: an engine-dispatched
callback or a function an ancestor script declares is Extensions, and a
`connect("sig", self, "method")` target or a `_on_<words>` name is Signals. Any
other function may sit in Custom or Methods, because only the author knows who
calls it. It reports `SCRIPT_SECTION_MISSING`, `SCRIPT_FUNCTION_UNSECTIONED`,
`SCRIPT_SECTION_PLACEMENT`, `SCRIPT_SECTION_ORDER`, `SCRIPT_SECTION_FORMAT`, and
`SCRIPT_SECTION_EXTRA` for the same structural defects the `MOD_SECTION_*` codes
name.

For compatibility, the checker still reads existing `# azskills-mod:` and
`# azskills-layout` comments. An existing mod comment overrides `--mod` and
suppresses the standalone check on that file; invalid mod comments report
`MOD_MARKER_INVALID`. An existing standalone comment still enables standalone
checking. Do not add either comment to new or edited code; use the flags.

The checker ships with fixtures that assert clean 3.x code passes and known
regressions fail:

```text
node plugins/godot-dev/scripts/check-godot-3x.ts --self-test
```

The API snapshot is generated from the official `3.6-stable` Godot source:

```text
https://github.com/godotengine/godot/tree/3.6-stable/doc/classes
https://github.com/godotengine/godot/blob/3.6-stable/modules/gdscript/gdscript_functions.cpp
```

The bundled index is a generated data file, not a replacement for the engine.
Regenerate it with `node plugins/godot-dev/scripts/build-api-index-3x.ts` when the
source snapshot is intentionally refreshed.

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

No Codex hook runs this checker for you. Treat it as part of every Godot 3.x
edit workflow:

- Run it after a coherent group of edits, not after each individual patch, so
  the overlay or working tree reflects a complete change.
- Run it project-wide after deleting, renaming, or moving scripts, scenes, or
  resources, because missing-path findings (`*_PATH`, such as
  `MISSING_EXTENDS_PATH` or `MISSING_AUTOLOAD_PATH`) only appear when the whole
  project is indexed.
- Run it again on the final revision before delivery, with `--strict` when
  warnings must block.
- Fix errors before continuing. A passing check is not proof that the project
  runs; the final gate below remains mandatory.

When writing Godot files through the shell, still prefer `apply_patch` for
edits so the diff is reviewable. A shell command can write Godot content from
inside a generated program, a build tool, or a path assembled at runtime, and
no static inspection can see that content; the explicit check is what catches
it.

## Final gate

Project-specific engine commands must go through the Godot Dev runtime lock:

```text
node "<plugin-root>/scripts/project-runtime.mjs" --project "<project>" -- --headless --quit
```

The runner detects `config_version=4`, binds `--path` and the working directory
to the project, and uses only `godot_3_executable` (or an already-installed
`godot` from `PATH` when that setting is blank). It checks the executable's
reported major version before launch and never falls back to Godot 4. The
PreToolUse hook denies direct Godot executable calls. If any `.uid` metadata is
present in a Godot 3 project, runtime launch is refused; do not open the project
with Godot 4 to inspect or remove it.

After the static check passes, use the project-runtime command above to run the
actual Godot 3.6 parser or a headless project check. The runner reads the engine
settings, never downloads or installs Godot, and reports an unavailable runtime
when the matching local executable is absent or invalid. Report its exact
command, exit code, output, and remaining unverified items.
