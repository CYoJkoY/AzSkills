# Comptime and C boundaries

## Comptime APIs

Use `comptime` for types, static configuration, and work that must happen during
compilation. Ordinary runtime arguments should stay runtime values unless a
specific specialization is needed. Type-producing functions follow official
`TitleCase` naming; ordinary functions use `camelCase`.

Prefer a concrete parameter type when it expresses the contract. Use `anytype`
where callers need a real family of compatible operations, and ensure failures
produce a useful compiler diagnostic. Over-specialization can increase compile
time and binary size; measure those costs when introducing generic hot paths.

Inspect `@typeInfo` and type-construction APIs in the versioned language docs
before reflecting over a type. Reflection tags and standard-library helpers
change between releases. In 0.17, `@hasDecl` reports public declarations only;
do not use it to discover another type's private implementation details.

Test representative instantiations, including relevant zero-sized and unusual
alignment cases. A generic declaration compiling once does not prove all
intended instantiations work. Use `@compileError` for an unsupported static
configuration and runtime validation for untrusted runtime input.

## C interoperability

Zig 0.17 removed `@cImport`. Use the external `translate-c` package when headers
need translation, pin a release compatible with the compiler, and read that
package's actual build API. `zig cc` compiling C and importing translated C into
Zig are different workflows; do not substitute one command for the other.

- Match the target, ABI, calling convention, header configuration macros,
  library versions, and link settings across translation and compilation.
- Use `extern struct` or an appropriate `extern union` for C layout. Ordinary
  Zig structs have no C-layout promise. Use `packed` only for a deliberate bit
  layout whose representation has been verified.
- Translate pointer nullability, sentinel termination, alignment, mutability,
  and lifetime explicitly. A C string is not automatically a length-delimited
  Zig slice. Validate lengths and ranges at the boundary.
- Keep allocation domains paired: a C allocator's result generally needs its
  matching C free function. Do not free it with a Zig allocator by assumption.
- `@ptrCast` does not prove alignment, valid memory, lifetime, or aliasing safety.
  A separate checked alignment operation may be required; trace the object that
  backs the pointer. `@bitCast` in 0.17 is not a general solution for extern
  aggregate reinterpretation.
- Add ABI/layout assertions and runtime integration tests on the supported C
  platforms. Compiling a target verifies only the compiler/link boundary.

Avoid unstable, unverified helper recipes in this reference. Resolve current
translation-package wiring from its pinned release and the installed compiler
instead of pasting a pre-0.17 `@cImport` example.
