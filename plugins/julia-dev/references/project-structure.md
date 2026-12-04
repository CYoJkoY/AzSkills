# Project structure

A Julia package is the unit of reuse, testing, and registration. This file fixes
the layout and the `Project.toml` fields that make a package installable, testable,
and reproducible. It backs the `project` mode and the structure gates of the
[julia-dev skill](../skills/julia-dev/SKILL.md).

## Canonical layout

```
MyPackage/
  Project.toml
  Manifest.toml          # applications and papers commit it; registered libraries do not
  src/
    MyPackage.jl         # module MyPackage ... include("file.jl") ... end
    solve.jl
    types.jl
  test/
    runtests.jl          # @testset "MyPackage" begin ... end
    Project.toml         # test-only dependencies
  docs/
    make.jl              # Documenter.jl
    src/index.md
  ext/
    MyPackagePlotExt.jl  # package extension for a weak dependency
  benchmark/
    bench.jl             # BenchmarkTools group, runnable in CI on demand
  .JuliaFormatter.toml
  .github/workflows/ci.yml
```

`Pkg.generate("MyPackage")` produces the skeleton; then fill `src/MyPackage.jl` and
`test/runtests.jl` before adding logic.

## Project.toml

The manifest the resolver reads. Every field below is load-bearing.

```toml
name = "MyPackage"
uuid = "3f5c0a7e-1b2d-4c8e-9a10-5b6d7c8e9f01"   # stable forever
authors = ["Your Name <you@example.org>"]
version = "0.1.0"

[deps]
LinearAlgebra = "37e2e46d-f89d-539d-b4ee-838fcccc9c8e"
StaticArrays = "90137ffa-7385-5640-81b9-e52037218182"

[weakdeps]
Makie = "ee78f7c6-11fb-53f2-987a-cfe4a2b5a57a"

[extensions]
MyPackagePlotExt = "Makie"

[compat]
julia = "1.9"
StaticArrays = "1"
Makie = "0.19, 0.20, 0.21"

[extras]
Test = "8dfed614-e22c-5e08-85e1-65c5234f0b40"

[targets]
test = ["Test"]
```

- `name`, `uuid`, and `version` are required. The `uuid` never changes; changing it
  breaks every dependent package.
- `[deps]` lists direct dependencies only; the resolver fills transitive ones into
  `Manifest.toml`. Do not list `stdlib` packages you do not `using`.
- `[compat]` must include `julia` and every direct dependency. A missing bound means
  the resolver may pick a version you never tested.
- If `test/Project.toml` exists, it holds the test-only deps and the root `[extras]`/
  `[targets]` are unnecessary; pick one scheme and keep it consistent.
- `[weakdeps]` + `[extensions]` + `ext/<Ext>.jl` replace `Requires.jl` on Julia 1.9+.
  The extension module is named `<Package><Feature>Ext`.

## The module file

`src/MyPackage.jl` defines exactly one module whose name matches the package:

```julia
module MyPackage

using LinearAlgebra
using StaticArrays

include("types.jl")
include("solve.jl")

export solve, Model

end # module
```

- Include files in dependency order: types before functions that use them.
- `export` only the public API. Keep helpers internal and prefix genuinely private
  names with `_` when it aids reading.
- Import what you use; a fully qualified `LinearAlgebra.norm` at a hot call site is
  fine and avoids name clashes.
- On Julia 1.11+, list the supported public names with the `public` keyword and let
  `export` stay small.

## Tests

`test/runtests.jl` runs under `Pkg.test()` in a clean environment built from the
test deps:

```julia
using Test
using MyPackage

@testset "MyPackage" begin
    @testset "solve" begin
        @test solve([1.0, 2.0]) ≈ [0.5, 1.0]
        @test @inferred(solve([1.0, 2.0])) isa Vector{Float64}
    end
end
```

- One `@testset` per public behavior; nested testsets name the unit under test.
- Use `@inferred` on hot entry points to lock type stability into the test suite.
- Test the numerical contract with `≈` and a stated tolerance, not `==`.
- Add `Aqua.jl` and `JET.jl` assertions in a dedicated `@testset "quality"` when the
  package is registered or shared.

## Docs, formatting, and CI

- `docs/make.jl` with `Documenter.jl` renders docstrings; `@docs` blocks tie the docs
  to the source so they cannot silently rot.
- Commit `.JuliaFormatter.toml` and run `format(".")`; a formatter-less tree turns
  every review into whitespace.
- `.github/workflows/ci.yml` runs a `julia-version` matrix, `Pkg.test()`, and the
  formatter check; cache the depot so a push rebuilds only what changed.

```yaml
name: CI
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        julia-version: ['1.9', '1', 'nightly']
    steps:
      - uses: actions/checkout@v4
      - uses: julia-actions/setup-julia@v2
        with:
          version: ${{ matrix.julia-version }}
      - uses: julia-actions/cache@v2
      - uses: julia-actions/julia-buildpkg@v1
      - uses: julia-actions/julia-runtest@v1
```

## Structure defects

- A single `src.jl` with thousands of lines instead of one concept per file.
- Logic in `scripts/` copied instead of a package the tests can import.
- No `[compat]`, or a `[compat]` without `julia`.
- An application that omits `Manifest.toml`, so it drifts on the next install.
- A `uuid` regenerated on refactor, or a package name that disagrees with the module.
