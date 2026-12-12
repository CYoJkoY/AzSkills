# Testing and review

## Executable evidence

Run the affected module's tests first. Prefer the project's build test step
when dependencies, options, libc, or imported modules need build-graph wiring.
Use `zig test src/root.zig` only when the module is self-contained.

The [bundled tests](../examples/src/root.zig) cover parsing success and failure,
owned allocation, and allocation failures with
`std.testing.checkAllAllocationFailures`. They use `std.testing.allocator` so
leaked storage is visible. Compile the examples with:

```text
zig build --build-file <plugin-root>/examples/build.zig
zig build test --build-file <plugin-root>/examples/build.zig
zig build test --build-file <plugin-root>/examples/build.zig -Doptimize=safe
zig build run --build-file <plugin-root>/examples/build.zig -- 42
```

For repository code, test observable behavior: empty input, invalid bytes,
boundary integers, truncated data, partial initialization, and cleanup after
failure. Allocation-failure injection is particularly useful for constructors
that allocate several resources; it requires a deterministic callback and a
properly freed success result. Inspect the installed helper's contract before
applying it to a stateful or I/O-heavy operation.

Zig's init template includes fuzzing through `std.testing.fuzz` and
`std.testing.Smith`. Use that exact version's template to construct fuzz inputs;
do not paste an older `std.testing.FuzzInput` example. Keep a finite unit-test
suite alongside fuzzing, record a reproducer for every discovered failure, and
bound fuzz runs appropriately in CI. Confirm the project's supported fuzz flags
with help; extended fuzzing is a separate operation from a normal test pass.

## Performance

Measure a representative baseline before changing data layout, allocation,
algorithms, or safety settings. Record compiler version, target CPU/features,
optimization mode, input size/distribution, warmup, repetitions, elapsed-time
distribution, and relevant memory/binary-size metrics. Compare equivalent
configurations and exclude build time unless that is the target metric.

Profile to identify the expensive work. Prefer reducing work or allocations
before introducing low-level casts or manual vectorization. Verify outputs and
ownership after each change. The `fast` and `small` optimization modes relax
runtime safety; a speedup obtained solely by changing the safety contract must
be described as such. Do not disable safety globally to hide a defect.

## Review severity

| Severity | Typical evidence |
| :--- | :--- |
| Blocker | Invalid memory access, use-after-free, double-free, silent corruption, unvalidated external lengths |
| High | Failure-path leak, incorrect result/error contract, broken supported build or ABI |
| Medium | Unsupported compiler API, missing target coverage, incomplete package inputs, fragile build ordering |
| Low | Naming, unnecessary public surface, duplication, or readability without a demonstrated correctness impact |

Report severity, file and line, observed evidence, consequence, and the smallest
complete fix. Identify a conditional risk as conditional, especially when it
depends on an undocumented caller invariant.

Trace the actual implementation before concluding:

- Who owns every allocation, handle, returned slice, and container element?
- Can an append invalidate an input slice or a pointer used later in the call?
- Does each `try` unwind everything acquired so far? Does success transfer
  ownership exactly once?
- Are integer operations, casts, sentinels, alignment, and external lengths valid
  on every supported target? Is `undefined` read before initialization?
- Does buffered output flush, and are output errors deliberately handled?
- Are changed declarations actually referenced by tests, and are build test
  executables run rather than merely compiled?
- Are compiler, dependency hashes, package paths, and C library inputs sufficient
  to reproduce the result away from the developer's machine?

End with observed verification and material limits. A clean review or successful
compile does not prove all runtime inputs, targets, or ownership paths correct.
