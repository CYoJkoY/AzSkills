# Ownership and I/O

Use the installed 0.17.1 `lib/std` implementation and tests for signatures.
The [runnable root](../examples/src/root.zig) and
[CLI](../examples/src/main.zig) demonstrate this reference's basic contracts.

## Allocation and containers

An allocating library API accepts `std.mem.Allocator`. Document whether it
returns owned storage, borrows input, or writes into caller-provided storage.
The caller frees returned owned slices with the same allocator. A borrowed
slice cannot outlive its backing storage; resizing an ArrayList can invalidate
element pointers and slices.

For `std.ArrayList(T)` in this version, begin with `.empty`, pass the allocator
to `append`, `appendSlice`, `toOwnedSlice`, and `deinit`, and handle allocation
failure. `last()` and `pop()` return optional values. Managed container variants
have different signatures; inspect the actual type before changing calls.

Choose lifetime before allocator implementation:

- Use stack or caller buffers for bounded work when capacity and overflow
  behavior are explicit.
- Use an arena for a whole request or compilation phase whose allocations die
  together. An arena is a poor default for a long-running loop that never resets.
- Use the application's supplied general-purpose allocator for independently
  freed allocations. Use `std.testing.allocator` in ownership tests so leaks
  become test failures.
- Prefer `SafeAllocator` for a manually constructed checking allocator in new
  0.17.1 code; inspect its initialization and teardown in installed sources.
  `main` can use the allocator already supplied in `std.process.Init`.

After acquisition, register cleanup immediately. Use `errdefer` for partially
constructed results that transfer ownership on success. `toOwnedSlice` transfers
the resulting slice to the caller; do not free it before returning it. Audit
every early return and every `try` after the first acquisition. Avoid copying
owning structs unless the type explicitly supports that operation.

`undefined` storage must be fully initialized before its bytes or fields are
read. Slice length is not capacity. Account for zero-sized inputs, integer
overflow in size calculations, pointer alignment, sentinel requirements, and
container growth invalidating aliases.

## Errors

Expose meaningful error unions. An explicit public error set is useful when it
is a stable API promise; inferred error sets work well for local plumbing.
`try` propagates, `catch` handles, and `errdefer` unwinds partial ownership.
The 0.17 error-capture form of `errdefer` is removed; error diagnostics belong
at a handling boundary. Do not convert an allocation or parsing error into
`unreachable` without proving it cannot occur.

Choose whether the application logs an error and exits or lets the runtime
report an unhandled error. Avoid reporting the same failure at every layer.
Keep optional absence (`?T`) separate from an operation failing (`E!T`).

## Entry point and explicit I/O

The 0.17.1 init template supports `pub fn main(init: std.process.Init) !void`.
It supplies `init.io`, `init.gpa`, process-lifetime `init.arena`, and arguments
through `init.minimal.args`. `init.arena.allocator()` is appropriate for data
that genuinely lives until process exit; temporary repeated work should use a
shorter lifetime or individually freed allocations.

`std.Io` carries the execution capability required by I/O operations. For
formatted stdout, initialize `std.Io.File.Writer` with `.stdout()`, the I/O
instance, and a caller buffer; write through its `.interface` and explicitly
`flush()`. The writer must not outlive its buffer or underlying file. Pass a
`*std.Io.Writer` into formatting logic so it can also write into a test buffer.

`std.debug.print` writes diagnostics while ignoring output errors; it is useful
for temporary debugging rather than reliable application output. Use a real
writer when failure matters. Keep binary/machine-readable stdout clean and send
logs to stderr. Closing files and flushing buffered writers are distinct
responsibilities: inspect the specific API rather than assuming one implies
the other.
