# Research workflow

A research result is trusted when an independent run reproduces it from the same
inputs, the same environment, and a stated validation. This file is the
reproducibility contract behind the `research` mode. See the
[julia-dev skill](../skills/julia-dev/SKILL.md) and
[project structure](project-structure.md).

## Pin the environment

- Commit `Manifest.toml` for an application, a paper, or an experiment: it records
  the exact versions the numbers came from. A registered library does the opposite
  and commits only `[compat]`.
- Activate the pinned environment explicitly: `julia --project=.` or
  `Pkg.activate(".")`; then `Pkg.instantiate()` restores `Manifest.toml` exactly.
- Record the Julia version beside the result; `julia --version` and the manifest
  together reproduce the toolchain.
- For a long-lived paper, tag a release and archive its manifest with the figures.

## Seed randomness

- Seed every stochastic source: `using Random; Random.seed!(20240101)`.
- Store the seed next to the output, not only in the script, so a figure can be
  regenerated after the script changes.
- Give each independent replicate its own seed from a recorded seed list; do not
  reuse one global stream across parallel tasks.
- A Monte Carlo, stochastic ODE/SDE, or random initialization without a recorded
  seed is not reproducible and must be flagged.

## Units and dimensions

- Take inputs with `Unitful.jl` and convert to base units at the boundary; a
  dimensional error should be a compile-time or test-time failure.
- `u"m/s"`, `1.0u"kg"`, and `ustrip(x)` at a proven inner kernel keep units out of
  the hot loop while the API stays physical.
- `DynamicQuantities.jl` is a lighter alternative when compile time matters more than
  the full `Unitful` registry.
- Assert dimensions in tests: `@test dimension(x) == u"m/s"` and unit-strip only where
  the math is checked by hand.

## Uncertainty

- A quantitative claim needs an uncertainty. Use `Measurements.jl` to propagate it,
  or bootstrap/finite-difference when the model is opaque.
- Report the estimator with its interval, method, and sample size; a bare point
  estimate is a weak claim.
- Distinguish discretization error (refinement) from statistical error (sampling);
  both belong in the reported total.

## Validation

- Validate against an analytic solution, a manufactured solution, or a conservation
  law whenever one exists; a solver that never meets a known answer is unverified.
- Run a refinement study: halve the step or mesh and confirm the error falls at the
  expected order before trusting the fine result.
- Check conservation and invariants (mass, energy, probability) at every step in a
  test; a drift beyond tolerance is a bug, not noise.
- Compare floating point with `isapprox` and a stated `rtol`/`atol`; `==` on `Float64`
  is a defect.

## Provenance

- Save each run with its inputs and parameters, not just its output. `DrWatson.jl`
  builds a filename with `@savename` and tags it with `tagsave`, so a directory of
  runs stays self-describing.
- Record the commit hash, Julia and package versions, and the command that produced
  each figure; a figure without its command is an anecdote.
- Keep inputs and derived data separate; never overwrite raw data with a processed
  version.
- A notebook is fine for exploration; move the functions that a result depends on into
  the package so the test suite can pin them.

## The scientific stack

- Differential equations: `DifferentialEquations.jl` for ODE/SDE/DAE/PDE; choose a
  solver and tolerances deliberately, and record them.
- Symbolic modeling: `ModelingToolkit.jl` for equation-based models and code
  generation; keep the symbolic model and the numeric experiment in separate layers.
- Data: `DataFrames.jl` for tabular results; `CSV.jl` and `Arrow.jl` for I/O.
- Plotting: `Makie.jl` for publication figures; save the figure script beside the
  data it reads.
- Optimization: `JuMP.jl` (with a solver) for mathematical programs; state the solver,
  tolerances, and optimality gap.
- A result is only as trustworthy as the weakest of its environment, seed, units, and
  validation. Close all four before claiming the result.
