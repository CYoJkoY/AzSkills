# Julia Mechanical Check

Run the doctor before returning or accepting a Julia change:

```text
node "<plugin-root>/scripts/julia-doctor.ts" --root "<project>" --json
```

The doctor is a fast, line-oriented audit of the package scaffold and common
performance hazards. It reads files and never edits them. It complements, but
does not replace, `@code_warntype`, allocation measurements, benchmarks, and
the package test suite.

## Options

- `--root <directory>` selects the package or application root. It defaults to
  the current directory.
- `--app` requires a committed `Manifest.toml`, which is the right gate for an
  application, a paper artifact, or any environment that must be reproduced
  exactly. A registered library may omit the manifest.
- `--strict` promotes warnings to errors, for a release or review gate.
- `--json` emits machine-readable errors, warnings, info, passed checks, and
  counts.
- `--self-test` runs the embedded clean and regression fixtures and exits
  without inspecting a project.

Exit code `0` means no blocking findings, `1` means errors were found or
`--strict` promoted warnings, and `2` means invalid arguments or a missing
`--root` directory.

## Coverage

Structure checks cover:

- `Project.toml` exists, declares `name`, a 36-character `uuid`, and a
  `version`.
- `src/<Name>.jl` exists and defines `module <Name>`.
- `[compat]` lists `julia`, and every dependency in `[deps]` has a bound.
- `test/runtests.jl` exists and declares at least one `@testset`.
- Test dependencies are declared in `test/Project.toml` or in
  `[extras]`/`[targets]`.
- `Manifest.toml` is present when `--app` is set.
- `.JuliaFormatter.toml` is present; its absence is a warning.

Source scans cover files under `src/` and report:

- `::Any` annotations and `Any` element types in containers.
- `eval(` and `@eval` in runtime paths.
- Assignments to `global` variables.
- `@time` in `src/`, which belongs in a benchmark script instead.
- The number of `@inbounds` sites, as an informational reminder to prove the
  bounds rather than silence them.

The check names in the JSON report are stable: `project-toml`, `project-name`,
`project-uuid`, `project-version`, `module-file`, `module-name`,
`compat-julia`, `compat-dep`, `tests`, `tests-testset`, `tests-deps`,
`manifest`, `formatter`, `any-type`, `any-container`, `eval`, `global`,
`time-macro`, and `inbounds`.

## Limits

The scan is lexical. It does not load Julia, resolve macros, infer types, or
execute code. It cannot prove type stability, detect every dynamic dispatch,
measure allocations, validate numerical correctness, or replace a benchmark.
A clean report means the scaffold and the named hazards are in order, not that
the code is fast or correct.

The final gate remains the real toolchain:

```text
julia --project=. -e "using Pkg; Pkg.instantiate(); Pkg.test()"
julia --project=. --check-bounds=yes -e "using Pkg; Pkg.test()"
```

For performance claims, also run `@code_warntype` on hot methods, measure with
`BenchmarkTools.@benchmark`, and record the command, Julia version, thread
count, and before/after numbers. For a release, consider Aqua.jl for package
hygiene and JET.jl for static analysis when those tools are already part of the
project.

See the [skill contract](../skills/julia-dev/SKILL.md),
[performance](performance.md), and [research workflow](research-workflow.md) for
the practices these checks support.