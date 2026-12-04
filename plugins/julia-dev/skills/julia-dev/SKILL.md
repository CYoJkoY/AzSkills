---
name: julia-dev
description: Write, optimize, and review Julia packages and scientific simulations for reproducible research, type-stable performance, fast edit-test cycles, and mature package structure.
---

# Julia Dev

Turn a Julia request into a packaged project, a performance pass, a reproducible
research workflow, or a ranked review of existing code. Julia rewards the habits
this skill enforces: a real package with a pinned environment, code that the
compiler can prove is type-stable, benchmarks that justify each optimization, and
a short edit-test loop that keeps a numerical experiment trustworthy while it is
still moving. This skill owns Julia project structure, the type-stability and
allocation discipline, the research-reproducibility contract, the test and
benchmark loop, and the review rubric. It does not cover non-Julia languages,
pure front-end work, or a language-agnostic refactor that never compiles a Julia
method.

## Contract

- Use when: a task creates or edits Julia code, a Julia package, a simulation, a numerical or scientific workflow, a benchmark, or a Julia test suite, or the request names Julia, `Project.toml`, `Pkg`, `@code_warntype`, `BenchmarkTools`, or a `.jl` source tree.
- Do not use when: the work is a Python, R, C++, C, or Fortran program; a notebook that never leaves one cell for exploratory plotting; a generic refactor; or a language-agnostic architecture decision that never produces Julia methods.
- Owns: the package layout and manifest, the type-stability and allocation contract, the reproducibility and environment contract, the edit-test-benchmark loop, and the ranked review rubric for Julia code.
- Inputs: the problem statement or paper, the expected inputs and outputs, the compute and thread budget, the Julia version and installed packages, the existing `Project.toml` and sources, and any benchmark, profile, or failing test output.
- Outputs: a runnable project or patch, a `Project.toml` with compat bounds, the tests and a benchmark that back the claims, and a verification table naming each gate with the command that proves it.
- Compose with: none. This skill is self-contained; if broader code-quality rules or delivery process are in scope, say so explicitly instead of depending on another plugin.
- Gates: the project has a valid `Project.toml` and a matching `src/<Name>.jl` module; hot functions are type-stable under `@code_warntype` or `Test.@inferred`; every performance claim is backed by a `BenchmarkTools` run or a profile; the environment is reproducible with a pinned `Manifest.toml` or explicit compat bounds.

## Modes

| Mode | Use when | Workflow | Output |
| :--- | :--- | :--- | :--- |
| `project` | A new package or simulation must be scaffolded or an existing tree audited for structure | Fix layout, manifest, module file, tests, docs, CI, and formatter; verify names and compat | Project tree plus a structure table |
| `write` | New Julia code must be written inside a project | Design types, write type-stable methods, add docstrings, add tests | Source files plus tests |
| `optimize` | Existing Julia code is too slow or allocates too much | Measure, find type instability and allocations, apply the smallest fix, re-measure | Patch plus before/after benchmark table |
| `research` | A numerical or scientific result must be trustworthy and reproducible | Pin environment, seed randomness, carry units, validate against analysis, record provenance | Reproducible workflow plus an evidence table |
| `iterate` | A session needs a fast edit-test loop or CI and formatter wiring | Set up Revise, tests, formatter, static checks, and CI | Working loop plus the commands |
| `review` | Existing Julia code needs a ranked defect pass | Parse structure, check type stability, allocations, reproducibility, and tests, rank by impact | Ranked findings with patches |

## Workflow

1. Read the request and pick a mode: a new artifact is `project`, code added to an existing project is `write`, a slowdown is `optimize`, a result that must be trusted is `research`, a slow loop is `iterate`, and an existing tree is `review`.
2. Fix the frame before writing code: name the Julia version, the package or application split, the thread and GPU budget, the inputs and outputs, and the accuracy target. A numerical task with no accuracy target stays in `review` until one is named.
3. Establish the structure from [project structure](../../references/project-structure.md). If a `Project.toml` exists, confirm the `name`, `uuid`, `[deps]`, and `[compat]`; if not, scaffold them before any logic lands in `src/`.
4. Write or trace the code against [performance](../../references/performance.md) and [research workflow](../../references/research-workflow.md): concrete types, type-stable methods, no non-const globals, units and seeds where the task is scientific.
5. Measure rather than assert. Run the benchmark or profile, then apply one change at a time and re-measure; record the command and the numbers.
6. Wire the loop from [fast iteration](../../references/iteration.md): `Revise`, `Pkg.test`, the formatter, and the static checks that keep the tree from drifting.
7. Verify against the quality gates, then emit the output contract with a row per gate and the exact command or line that proves it.

## Mature package structure

A code base that ships Julia code and is meant to be reused is a package, not a
folder of scripts. The minimum layout is:

```
MyPackage/
  Project.toml
  Manifest.toml        # applications and papers; not registered libraries
  src/MyPackage.jl     # module MyPackage ... end
  src/                 # one concept per file, included in dependency order
  test/runtests.jl     # @testset, imported through test/Project.toml
  test/Project.toml    # test-only deps so the runtime env stays lean
  docs/make.jl         # Documenter.jl, docstrings rendered
  ext/                 # package extensions for optional dependencies
  benchmark/           # BenchmarkTools setup, runnable in CI on demand
```

- `Project.toml` carries `name`, a stable `uuid`, `version`, `[deps]`, `[compat]`, and `[extras]`/`[targets]` when tests are not split into `test/Project.toml`.
- `[compat]` lists `julia` and every direct dependency with a lower bound; an unbounded dependency is a reproducibility defect, not a convenience.
- `src/<Name>.jl` defines `module Name`; the file name and module name must match the package name or `using Name` fails.
- One concept per file, included in dependency order from the module; a 3000-line single file is a structure defect even when it runs.
- Optional dependencies use `[weakdeps]` plus `ext/` package extensions on Julia 1.9+; `Requires.jl` is a fallback for older targets only.
- Registered libraries keep compat bounds and let the resolver pick versions; applications and research code commit `Manifest.toml` so a result reproduces months later.
- The public surface is deliberate: export sparingly, mark internals, and keep `eval` and `@eval` out of runtime paths.

## Performant Julia

Type stability is the first performance contract, not a micro-optimization.

- Every hot function returns one concrete type for its input types. Prove it with `@code_warntype`, `@code_typed`, or `Test.@inferred`; a red `Any` or `Union` in the body is a defect.
- Struct fields have concrete types. A `field::Any`, a `Vector{Any}`, or a `Dict{Any,Any}` in a hot path forces dynamic dispatch; parameterize the struct or widen only at the edge.
- Globals are `const`. A non-const global is read through a type-unstable lookup on every access; pass state as an argument or make it `const`.
- Split hot loops into small type-stable functions (a function barrier) so the compiler specializes the inner kernel instead of the outer script.
- Mutate in place for hot paths: `!` APIs, `mul!`, `lu!`, `copyto!`, preallocated buffers, and `@views` to slice without copying; return new arrays from the friendly wrapper.
- `@inbounds` is allowed only where the bounds are proven on the same lines; `@simd` and `@fastmath` only after a benchmark shows they help and a test shows the result still matches.
- Reach for `StaticArrays` for small fixed sizes, `LoopVectorization`/`@turbo` for dense numeric kernels after plain code is correct, and `KernelAbstractions`/`CUDA` for GPU work only when the workload is large enough to amortize transfer.
- Measure with `BenchmarkTools`: `@btime` for time, `@ballocated` and `@allocated` for memory, and a warm-up call so compile time is not measured. `@time` in `src/` is a defect; it belongs in an experiment script.
- Profile before guessing: `Profile.@profile` with `ProfileView` or `PProf`, and `julia --track-allocation=user` for allocation sites. Optimize the frame the profile names, not the frame that looks slow.

## Reproducible research

Trust in a numerical result depends on the environment, the inputs, and the
validation, not only the code.

- Pin the environment: commit `Manifest.toml` for applications and papers, activate it with `--project=@.` or `Pkg.activate`, and restore it with `Pkg.instantiate`.
- Seed every source of randomness with `Random.seed!` and record the seed beside the result; a Monte Carlo or stochastic solver without a recorded seed is not reproducible.
- Carry units with `Unitful.jl` (or `DynamicQuantities.jl`) at boundaries and drop them only in proven inner kernels; a dimensional mismatch should fail a test, not a reviewer's eye.
- Propagate and report uncertainty with `Measurements.jl` when the claim is quantitative; a point estimate without an uncertainty is a weak claim.
- Validate against an analytic solution, a manufactured solution, or a refinement study when one exists; a solver that never meets a known answer is unverified.
- Compare floating point with `isapprox` and a stated tolerance; equality on `Float64` results is a defect.
- Record provenance: inputs, commit hash, Julia and package versions, and the command that produced each figure, so a result can be regenerated. `DrWatson.jl` names and tags saved runs when a project grows many of them.

## Fast iteration

A slow loop is a correctness risk, because nobody reruns a slow test.

- Use `Revise.jl` with `includet` in the REPL so method edits reload without a restart; `include` reruns a file and redefines everything, which drifts state.
- Develop with `julia --project=.` and `Pkg.develop(path=".")` so the package under edit is the package under test.
- Keep the unit tests fast and the integration tests separate; run `Pkg.test()` for the full set and a targeted `@testset` while iterating.
- Wire the static quality gate in CI: `JET.jl` for type and dispatch errors, `Aqua.jl` for ambiguities, unbound arguments, stale deps, and piracy, and `ExplicitImports.jl` for qualified use.
- Format with `JuliaFormatter.jl` and a committed `.JuliaFormatter.toml`; run `format(".")` before review so diffs stay about behavior.
- CI runs the Julia version matrix, `Pkg.test()`, and a bounds-checked pass; cache the depot and precompile so the loop stays short.

## Quality gates

- `Project.toml` parses, the `uuid` is stable, and `src/<Name>.jl` defines `module Name` matching the file.
- `[compat]` lists `julia` and every direct dependency with a lower bound; applications commit a `Manifest.toml`.
- Every hot function is type-stable under `@code_warntype`, `@code_typed`, or `Test.@inferred`; no `Any`-typed struct field or `Vector{Any}` sits in a hot path.
- No non-const global is read in a hot path; `@inbounds` appears only where the bounds are proven.
- Every performance claim is backed by a `BenchmarkTools` run or a profile, with the command and numbers recorded.
- `test/runtests.jl` runs with `@testset` and at least one test per public behavior; scientific code validates against analysis, a refinement, or a known answer.
- The environment reproduces: `Pkg.instantiate` plus the committed manifest (or compat bounds) yields the tested versions.

## Output contract

Return the runnable project or the patch, then a verification table with one row
per gate, marking each `PASS`, `FAIL`, or `WARN` with the exact command, file, and
line that proves it. For `optimize` and `review`, lead with the measured
before/after table or the ranked findings, ordered by impact, before the rewrite.
State any unresolved assumption, missing dependency, or unverified claim instead
of hiding it behind a green table.

## References

- [Project structure](../../references/project-structure.md) - the canonical package layout, `Project.toml` fields, extensions, compat, CI, and formatting.
- [Performance](../../references/performance.md) - type stability, allocations, views and in-place APIs, benchmarks, profiling, threading, and when not to optimize.
- [Research workflow](../../references/research-workflow.md) - pinned environments, seeds, units, uncertainty, validation, and provenance.
- [Fast iteration](../../references/iteration.md) - `Revise`, the test loop, static quality checks, formatting, and CI caching.
- [Review checklist](../../references/review-checklist.md) - a ranked severity rubric for auditing existing Julia code.
- [Doctor](../../references/mechanical-check.md) - the scripted structure-and-hazard check that backs the structure gates.
