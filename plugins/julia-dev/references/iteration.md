# Fast iteration

A short edit-test cycle is what keeps a numerical experiment correct while it is
still moving. This file backs the `iterate` mode: hot reload, a tight test loop, and
the static checks and CI that stop the tree from drifting. See the
[julia-dev skill](../skills/julia-dev/SKILL.md) and
[project structure](project-structure.md).

## Hot reload with Revise

- Put `using Revise` in `~/.julia/config/startup.jl` so every REPL session reloads
  edits automatically.
- Load the package with `includet("src/MyPackage.jl")`, not `include`; `includet`
  tracks the file tree and redefines only what changed on save.
- `include` reruns a file and re-executes its top-level effects; use it once to load,
  then `Revise` for edits. Mixing the two drifts state.
- When a change does not take, check that the file you edited is inside the tracked
  tree and that `Revise` is loaded before the package.

## The test loop

- Run the full suite with `Pkg.test()`; it builds a clean environment from the test
  deps, so a test that passes there passes for a user.
- While iterating, run one testset directly for speed: `include("test/runtests.jl")`
  in a Revise session, or `Pkg.test(; test_args=["solve"])` and read the arguments in
  `runtests.jl`.
- Keep unit tests fast (milliseconds) and integration or convergence tests separate;
  nobody reruns a slow suite, and an unrun suite hides regressions.
- Add a failing test before a fix, and keep it as the regression guard.
- Watch test time: a suite that creeps past a minute wants a split, not more patience.

## Develop against the package

- `julia --project=.` activates the local environment; `Pkg.develop(path=".")` makes
  the package under edit the package under test in another environment.
- Precompile once with `Pkg.precompile()`; on Julia 1.11+ native code lands in
  package images so the next load is fast.
- For a slow first run, reduce time-to-first-execution with `PrecompileTools.jl`:

```julia
using PrecompileTools
@setup_workload begin
    @compile_workload begin
        A = rand(10, 10); b = rand(10)
        solve(A, b)
    end
end
```

## Static quality checks

Run these in CI and before a review; each catches a class of defect that tests miss.

- `Aqua.jl`: `Aqua.test_all(MyPackage)` checks method ambiguities, unbound type
  parameters, stale dependencies, undefined exports, and type piracy.
- `JET.jl`: `JET.test_package(MyPackage)` reports type errors and dispatch problems
  the compiler discovers without running the code.
- `ExplicitImports.jl`: flags names used but not imported, and imports that are not
  used, so a dependency list stays honest.
- `Test.detect_ambiguities(MyPackage)` when you want the ambiguity check without Aqua.

## Format and lint

- Commit `.JuliaFormatter.toml`; run `format(".")` (JuliaFormatter) before review so
  diffs stay about behavior.
- In CI, `format("."; overwrite=false)` fails on an unformatted tree.
- Keep one style across the package; a formatter-less tree turns every review into a
  whitespace argument.

## CI that keeps the loop short

- Run a Julia version matrix (the minimum `[compat]` bound, the current stable, and
  optionally `nightly`) so a break at the floor is caught before users hit it.
- Cache the depot with `julia-actions/cache` and precompile with
  `julia-actions/julia-buildpkg`; a warm cache turns a five-minute job into seconds.
- Run the suite bounds-checked (`--check-bounds=yes`) in CI so an `@inbounds` shortcut
  cannot hide an out-of-range access that a test would otherwise catch.
- Add a benchmark job (manual or scheduled) that runs `benchmark/bench.jl` and
  compares against a stored baseline; performance regressions then show up as
  numbers, not anecdotes.
