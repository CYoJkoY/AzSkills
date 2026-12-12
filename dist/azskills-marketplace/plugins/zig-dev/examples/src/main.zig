const std = @import("std");
const core = @import("core");

pub fn main(init: std.process.Init) !void {
    const args = try init.minimal.args.toSlice(init.arena.allocator());
    const count = try core.parseCount(if (args.len > 1) args[1] else "0");
    var stdout_buffer: [1024]u8 = undefined;
    var file_writer: std.Io.File.Writer = .init(.stdout(), init.io, &stdout_buffer);
    const writer = &file_writer.interface;
    try writer.print("count={d}\n", .{count});
    try writer.flush();
}
