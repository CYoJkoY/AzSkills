# Review checklist

A ranked defect pass for existing Julia code. Lead with the highest-impact finding,
state the exact file and line, and give the smallest patch that removes it. Rank by
severity, then by how many call sites it touches. See the
[julia-dev skill](../skills/julia-dev/SKILL.md).

## Severity rubric

- **Blocker** - wrong result, silent corruption, or a crash on a supported input.
- **High** - a hot path that is type-unstable or allocates unboundedly; a result that
  cannot be reproduced.
- **Medium** - a structure or compat defect that will break on the next version.
- **Low** - style, dead code, and naming that cost time without changing results.

Report every finding with `severity`, `file:line`, the evidence (a `@code_warntype`
line, a profile frame, a benchmark number, a missing field), and the fix.

## Correctness

- Does the code meet an analytic or manufactured solution, or a conservation law? A
  solver with no validation is unverified.
- Are floating-point comparisons `isapprox` with a stated tolerance, not `==`?
- Are edge cases (empty input, size zero, a single element, NaN/Inf) handled or tested?
- Does an error path throw a typed exception with a useful message instead of returning
  a sentinel like `-1` or `nothing` that callers forget to check?

## Type stability and performance

- `@code_warntype` the hot functions; every red `Any`/`Union` is a finding.
- Struct fields and container element types are concrete; flag `field::Any`,
  `Vector{Any}`, `Dict{Any,Any}` in a hot path.
- Non-const globals read inside functions; flag each with the fix (`const` or a
  parameter).
- Allocations in inner loops: temporary arrays, `x[:, j]` instead of `@views`, a
  return-new API used where an in-place `!` variant exists.
- `@inbounds` without a proven bounds argument on adjacent lines; `@simd` over a loop
  with a carried dependency; `@fastmath` without a tolerance test.
- Every claimed optimization has a `@btime`/`@ballocated` or profile behind it; a fast
  path with no number is a guess.

## Structure

- `Project.toml` has `name`, stable `uuid`, `version`, `[deps]`, and a `[compat]`
  covering `julia` and every direct dependency.
- `src/<Name>.jl` defines `module Name` matching the package; the file name and module
  name agree.
- One concept per file; flag a monolithic file and a `scripts/` folder that the tests
  cannot import.
- `test/runtests.jl` uses `@testset` with at least one test per public behavior;
  `test/Project.toml` exists when the test deps are not in root `[extras]`/`[targets]`.
- Optional deps use `[weakdeps]` + `ext/`, not `Requires.jl`, on Julia 1.9+.

## Reproducibility

- Applications and papers commit `Manifest.toml`; a missing manifest is a finding.
- Every stochastic path seeds `Random.seed!` and records the seed.
- Units are carried at boundaries; a bare `Float64` that should be a quantity is a
  finding when the domain is physical.
- Provenance is recorded: commit hash, versions, and the command behind each figure.

## Iteration hygiene

- `Revise`/`includet` for edit loops; flag a workflow that restarts Julia to pick up a
  method change.
- A formatter config is committed; flag a tree with no `.JuliaFormatter.toml`.
- CI runs `Pkg.test()` on a version matrix, bounds-checked, with a warm cache.
- `Aqua.jl`/`JET.jl` run in CI; flag a shared package with neither.

## Output of a review

Order findings blocker to low, and for each give: severity, `file:line`, evidence,
and a patch or a precise instruction. Close with the gates that passed and the ones
that could not be checked (and why), rather than implying a clean bill of health.
