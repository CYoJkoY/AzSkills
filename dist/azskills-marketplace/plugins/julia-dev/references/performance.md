# Performance

Julia is fast when the compiler can specialize, and slow when it cannot. This file
is the performance contract behind the `optimize` mode: find the instability or the
allocation, fix it with the smallest change, and prove the gain with a measurement.
See the [julia-dev skill](../skills/julia-dev/SKILL.md) and
[project structure](project-structure.md).

## Measure first

Never optimize without a number. Compile time and a cold first call are not the
kernel time you want.

```julia
using BenchmarkTools
f(x) = sum(abs2, x)              # warm the compiler
@btime f($x)                     # $ interpolates so the global is not measured
@ballocated f($x)                # bytes allocated per call, for a single-result function
```

- `@btime` reports min time after a calibration run; `@belapsed` returns the number
  when you need to assert on it in a test.
- Interpolate inputs with `$x` so a `const` global lookup is not part of the timing.
- `@allocated` of `0` bytes on a hot scalar kernel is the target; returning a new
  array legitimately allocates.
- Profile with `Profile.@profile f(x)` then `ProfileView.@profview` or `PProf`; use
  `julia --track-allocation=user` to attribute allocations to lines.
- Compare against a reference implementation before chasing an absolute number; a
  second faster than a naive loop may still be 50x slower than a tuned BLAS call.

## Type stability

A type-stable function returns the same concrete type for a given input type. An
unstable return forces boxing and dynamic dispatch on every call.

```julia
# unstable: returns Union{Float64, Int}
g(x) = x > 0 ? 1.0 : 0

# stable: both branches share a concrete type
g(x) = x > 0 ? 1.0 : 0.0
```

- Check with `@code_warntype g(1)`; red `Any`/`Union` in the body is the defect.
- `@code_typed optimize=true f(args...)` shows the specialized IR when you need to
  see whether a call was inlined or devirtualized.
- `Test.@inferred f(args...)` asserts the return type in the test suite, so a later
  edit that breaks stability fails CI instead of quietly slowing the code.
- A `Union{T, Missing}` is stable if it is small and handled; the problem is an open
  `Union` or `Any` that the compiler cannot narrow.

## Types and containers

- Do not put `Any` in a field that a hot loop reads: `struct S; a::Any; end` boxes
  everything. Parameterize: `struct S{T}; a::T; end`.
- `Vector{Any}` and `Dict{Any,Any}` defeat the element-type specialization. Use a
  concrete element type or a `Union` of concrete types.
- Abstractly typed containers (`Vector{Real}`) box each element. Use `Vector{Float64}`
  or a parametric struct holding a concrete array.
- `StaticArrays.SVector`/`MVector` for small fixed sizes avoid heap allocation and
  let sizes fold into the type; do not use them for large or dynamic data.
- Structs with many fields that change rarely can be `isbits`; keeping them `isbits`
  lets them pass in registers.

## Globals and scope

- A non-const global is type-unstable: `σ = 1.0` read in a loop is a dynamic lookup.
  Use `const σ = 1.0` or pass it as a function argument.
- Wrap a script in a `main()` function or a module; top-level loops in the REPL are
  slow for the same reason.
- A function barrier: outer code can be loosely typed as long as the inner kernel it
  calls is type-stable and receives concrete arguments.

## Allocation and in-place APIs

- Return-new at the edges, mutate inside: give users `solve(A, b)` and implement the
  hot path with `solve!(out, A, b)`.
- Reuse buffers across iterations instead of allocating a temporary per step.
- `@views` or `view(x, :, j)` slices without copying; `x[:, j]` copies.
- Use the in-place linear-algebra entry points: `mul!(C, A, B)`, `ldiv!(F, b)`,
  `lu!(A)`, `copyto!`. They reuse storage and dispatch to BLAS/LAPACK.
- Comprehensions and `map` allocate a result array by design; that is fine unless it
  sits inside a hot loop, where a preallocated `@simd` loop or `map!` wins.

## Low-level tools, used with proof

- `@inbounds` removes bounds checks and is a memory-safety promise; use it only when
  the index is provably in range on the same lines, and keep a bounds-checked test.
- `@simd` lets the compiler reorder a loop; the iteration must be free of loop-carried
  dependencies.
- `@fastmath` relaxes IEEE semantics (no NaN/Inf guarantees); only where the numerics
  allow it and a test confirms the result still meets tolerance.
- `LoopVectorization.@turbo` accelerates dense numeric loops after the plain version
  is correct; it needs contiguous, type-stable inputs.
- `Base.@assume_effects` and `@constprop` are expert tools; reach for them only after
  a profile and a benchmark justify the risk.

## Threads and accelerators

- Start Julia with `--threads=auto`; guard shared writes with locks or partition the
  work so each task owns its slice.
- `Threads.@threads for` over independent indices; `Threads.@spawn` plus `fetch` for
  irregular tasks. Avoid false sharing by chunking contiguous ranges.
- GPU work pays off only when the kernel dwarfs the transfer: use `CUDA.jl` for
  NVIDIA, `AMDGPU.jl` for AMD, and `KernelAbstractions.jl` to write one kernel that
  runs on CPU and GPU.
- Automatic differentiation: `ForwardDiff` for small Jacobians, `Zygote` for
  reverse-mode over array code, `Enzyme` when the derivative must be as fast as the
  primal. Verify the gradient against finite differences once.

## When not to optimize

- Correctness and a clear structure come first; a fast wrong answer is worthless.
- Do not hand-roll a kernel that a maintained library already ships (BLAS, SparseArrays,
  DifferentialEquations); tune the call, not the wheel.
- Do not micro-optimize cold code; the profile, not intuition, names the hot frame.
- Do not keep a faster path that fails the type-stability or accuracy test; delete it.
