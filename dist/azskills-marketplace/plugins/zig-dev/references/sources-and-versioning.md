# Sources and versioning

Baseline: **Zig 0.17.1**, checked on 2026-12-13. The official download index lists
0.17.1 with release date 2026-11-02. Plugin version `1.0.0` is independent of
the supported Zig compiler version.

## Authority order

1. [Versioned language reference](https://ziglang.org/documentation/0.17.1/),
   including the [style guide](https://ziglang.org/documentation/0.17.1/#Style-Guide).
2. The installed compiler's `lib/std`, `lib/init`, CLI help, and executable tests.
   `zig env` locates that installation. For a disputed standard-library signature,
   read its declaration, implementation, and nearby tests in that exact version.
3. [Official 0.17.0 release notes](https://ziglang.org/download/0.17.0/release-notes.html)
   for migration rationale; [download index](https://ziglang.org/download/index.json)
   for available releases; [official build-system guide](https://ziglang.org/learn/build-system/)
   for concepts. Unversioned guides may describe a different compiler: validate
   their examples locally.
4. Community material for design idioms after the version boundary is fixed.

## Community practice

- [Ziggit](https://ziggit.dev/): inspect concrete allocator, build, and language
  discussions and their dates/versions. A forum answer is a useful proposal,
  rather than a language specification or proof of consensus.
- [Ziglings](https://codeberg.org/ziglings/exercises): small exercises for language
  mechanics. Check the selected revision's compiler requirement before using it.
- [zig.guide](https://zig.guide/): secondary explanations; select the documented
  language version and revalidate APIs on 0.17.1.
- [TigerBeetle style guide](https://github.com/tigerbeetle/tigerbeetle/blob/main/docs/TIGER_STYLE.md):
  a respected systems-code reference for explicit bounds, invariants, ownership,
  and assertions. Its naming, limits, and operational policies belong to that
  project; do not impose the entire guide on an unrelated Zig project.

Broadly useful idioms are explicit allocation, scoped cleanup, small public
surfaces, error unions, compile-time configuration, and built-in formatting and
testing. Follow the official style guide and repository convention when
communities differ. Do not install dependencies or prescribe one framework
merely because a community example uses it.

## Migration checkpoints

Check each affected use, rather than applying blind text replacements. Some old
names remain deprecated aliases; others are removed or change semantics.

| Older pattern | 0.17 direction / check |
| :--- | :--- |
| `std.builtin`, `OptimizeMode`, `.Debug` / `.ReleaseSafe` | `std.lang`, `Optimize`, `.debug` / `.safe` / `.fast` / `.small`; confirm build option spellings with help |
| `@intFromEnum`, `@enumFromInt` | `@backingInt`, `@fromBackingInt`; validate input before constructing an enum |
| `@cImport` | External `translate-c` package; pin a compatible package and read its build API |
| `errdefer \|err\|` | Error capture removed; design diagnostics where the error is actually handled |
| `void{}`, array repetition with `**` | `{}` for void; use `@splat` with an appropriate result type for repetition |
| `@hasDecl` used to probe private declarations | It only reports public declarations; expose a deliberate capability when needed |
| `@bitCast` involving extern aggregates | Semantics changed; inspect representation and use a suitable extern union or pointer-based design with alignment/lifetime checks |
| `std.heap.DebugAllocator` / `StackFallbackAllocator` | Prefer `SafeAllocator` / `BufferFirstAllocator`; check source for compatible options |
| `std.fmt.allocPrint` | Formatting allocation moved to allocator methods; prefer `allocator.print` in new code, inspect deprecated helpers before migrating |
| `ArrayList.getLast` / `getLastOrNull` | `last()` returns an optional value; `lastPtr()` returns an optional pointer |
| `@import("builtin").os` / `.cpu` / `.abi` | Read from `builtin.target` |
| `b.build_root` | `b.root`; prefer `b.path(...)` for source paths |
| Old build run-argument plumbing | Use `addPassthruArgs()` for run-step arguments; inspect renamed artifact-argument APIs before changing custom steps |
| Old global I/O or entry-point examples | Follow `std.process.Init`, `init.io`, and `std.Io` from the installed init template |

For every future baseline update, recheck the download index, language docs,
release notes, installed init template, and changed std implementations. Compile
the bundled examples and run their tests with the proposed compiler before
claiming support. Never silently substitute `master` for this pinned baseline.
