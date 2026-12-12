const std = @import("std");

pub fn build(builder: *std.Build) void {
    const target = builder.standardTargetOptions(.{});
    const optimize = builder.standardOptimizeOption(.{});
    const core = builder.addModule("zig_dev_example", .{
        .root_source_file = builder.path("src/root.zig"),
        .target = target,
        .optimize = optimize,
    });
    const executable = builder.addExecutable(.{
        .name = "zig-dev-example",
        .root_module = builder.createModule(.{
            .root_source_file = builder.path("src/main.zig"),
            .target = target,
            .optimize = optimize,
            .imports = &.{.{ .name = "core", .module = core }},
        }),
    });
    builder.installArtifact(executable);
    const run = builder.addRunArtifact(executable);
    run.addPassthruArgs();
    builder.step("run", "Run the example").dependOn(&run.step);
    const tests = builder.addTest(.{ .root_module = core });
    const run_tests = builder.addRunArtifact(tests);
    builder.step("test", "Run ownership and parsing tests").dependOn(&run_tests.step);
}
