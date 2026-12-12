---
name: zig-dev
description: Write, debug, migrate, optimize, and review Zig 0.17.1 projects, build.zig and build.zig.zon files, allocator ownership, explicit std.Io, comptime APIs, C integration, and Zig tests using official versioned documentation first.
---

# Zig Dev

Build Zig libraries and applications against **Zig 0.17.1**. Use the official
language reference, the matching compiler's standard-library sources, and its
`zig init` template as the API authority. Community practice helps choose a
design; it cannot override the target compiler's behavior.

## Contract

- Use when: a task creates, fixes, migrates, optimizes, or reviews Zig source, a Zig build graph, a package manifest, Zig tests, or a Zig/C boundary.
- Do not use when: a task only uses Zig as a C/C++ compiler and changes no Zig code or build logic, or concerns another language.
- Owns: version-correct Zig APIs, allocator and resource ownership, explicit I/O, comptime boundaries, build and package structure, tests, and target-specific verification.
- Inputs: repository instructions, compiler version, source/build files, supported targets, dependencies, failure output, and the requested behavior or performance target.
- Outputs: a focused patch or runnable project, ownership and compatibility decisions where relevant, and evidence from the target toolchain.
- Compose with: none required. Follow the project's authorized delivery workflow; using this skill grants no publishing or deployment authority.
- Gates: confirm the compiler version; verify changed APIs in matching official sources; format, compile, and run relevant tests; distinguish cross-compilation from execution; report any untested target or blocked gate.

## Modes

| Mode | Use when | Result |
| :--- | :--- | :--- |
| `project` | Create a library, executable, or package | Minimal build graph, manifest, public root, tests, and exact toolchain pin |
| `write` | Add or fix Zig behavior | Version-correct implementation with ownership and error-path tests |
| `migrate` | Port an older Zig tree | API/source inventory, incremental changes, and target-version evidence |
| `optimize` | Reduce time, memory, or binary size | Baseline, profile-driven patch, and comparable measurements |
| `review` | Inspect an existing Zig project | Ranked findings with location, evidence, impact, and a precise fix |

## Workflow

1. Read repository instructions, `build.zig`, `build.zig.zon`, and changed code.
   Run `zig version` and `zig env`. Default new work to 0.17.1; preserve an
   existing supported-version contract unless migration is part of the task.
   A version mismatch is a finding, never permission to replace the compiler.
2. Resolve uncertain APIs through [sources and versioning](../../references/sources-and-versioning.md).
   For migration, consult its compatibility table before editing. Do not mix
   master documentation, old tutorials, and 0.17.1 code.
3. For structure or build changes read [project and build](../../references/project-and-build.md).
   Prefer `zig init` from the actual compiler over a remembered template.
4. Trace allocation, borrowed slices, errors, handles, and I/O through the full
   changed path using [ownership and I/O](../../references/ownership-and-io.md).
   Read [comptime and C](../../references/comptime-and-c.md) for generic code,
   ABI boundaries, translated headers, or target-dependent layouts.
5. Implement the smallest complete behavior change, preserving local naming
   and module conventions. Official style prefers `TitleCase` types,
   `camelCase` functions, and `snake_case` variables and files; type-producing
   functions use `TitleCase`. Let `zig fmt` settle whitespace.
6. Apply [testing and review](../../references/testing-and-review.md), starting
   with affected tests and then the project's build/test steps. For performance
   work record the workload, compiler, target, optimization mode, and before/after
   results. Correctness and ownership must survive the optimization.
7. Return the patch or findings with the evidence described below. Treat absent
   tests, unavailable toolchains, and cross-target execution as explicit limits.

## Development standards

- Accept an allocator where an API allocates; document who frees returned
  storage and when borrowed data expires. Prefer values and slices over
  unnecessary pointer ownership or hidden global state.
- Put `defer` after successful acquisition and `errdefer` after partial ownership
  begins. Use `try` for propagation; handle errors where a recovery decision or
  useful application diagnostic exists. `catch unreachable` requires a proven
  invariant rather than a desire to ignore an error.
- Pass `std.Io` or a reader/writer capability at I/O boundaries. Keep application
  output on stdout and diagnostics on stderr; explicitly flush buffered output.
- Keep public modules narrow. Prefer concrete types until a real caller needs
  genericity; use `comptime` for type/configuration work with clear diagnostics.
- Validate external input before indexing, casting, allocating, or interpreting
  a binary layout. `undefined` is uninitialized storage, never a default value.
  Safety checks do not replace ownership proofs or protocol validation.
- Use the official style guide and `zig fmt` first. Community references are
  secondary design evidence, often written for older Zig versions; check each
  suggested API against 0.17.1 and preserve project-specific choices.

## Quality gates

- `zig version` reports the intended compiler; the package minimum and the exact
  CI/toolchain pin express different contracts and agree with tested support.
- `zig fmt --check build.zig build.zig.zon src` passes for the applicable paths.
- The project's `zig build` and `zig build test` steps pass; direct `zig test`
  is appropriate for a self-contained module. Tests exercise affected public
  behavior, failure paths, and ownership, rather than only successful compilation.
- Run Debug and safety-enabled release tests when relevant. In 0.17.1 the
  standard optimization values are `debug`, `safe`, `fast`, and `small`; confirm
  project flags with `zig build --help` before assuming an older spelling.
- Compile the supported target set. Run target tests only on a suitable runner;
  compiling a foreign target does not prove runtime behavior.
- Explain allocation lifetimes, cleanup on failures, I/O flush/close behavior,
  and any unsafe operation touched by the change. Back performance claims with
  measurements under the deployment configuration.

## Output contract

Lead with the result or ranked findings. Include exact verification commands,
compiler version, tested targets and optimization modes, and observed results.
Use `PASS`, `FAIL`, or `NOT RUN` for material gates, giving a reason for blocked
ones. Link changed files and identify unresolved compatibility or runtime
limitations. Do not present documentation lookup or a lexical scan as proof
that code compiles or runs.

## References

- [Sources and versioning](../../references/sources-and-versioning.md): authority order, official and community links, and 0.17 migration traps.
- [Project and build](../../references/project-and-build.md): package identity, dependencies, build graph, targets, and CI.
- [Ownership and I/O](../../references/ownership-and-io.md): allocation, errors, containers, and a 0.17.1 application entry point.
- [Comptime and C](../../references/comptime-and-c.md): generics, ABI, pointer casts, and translated headers.
- [Testing and review](../../references/testing-and-review.md): failure injection, fuzzing, review severity, and performance evidence.
- [Runnable examples](../../examples/build.zig): a small build, CLI, allocation tests, and an allocation-failure test.
