const std = @import("std");

pub const ParseError = error{ Empty, Invalid };

pub fn parseCount(text: []const u8) ParseError!u32 {
    if (text.len == 0) return error.Empty;
    return std.fmt.parseInt(u32, text, 10) catch return error.Invalid;
}

pub fn duplicateCounts(allocator: std.mem.Allocator, input: []const u32) ![]u32 {
    var counts: std.ArrayList(u32) = .empty;
    errdefer counts.deinit(allocator);
    try counts.appendSlice(allocator, input);
    try counts.appendSlice(allocator, input);
    return counts.toOwnedSlice(allocator);
}

fn checkDuplicateCounts(allocator: std.mem.Allocator) !void {
    const counts = try duplicateCounts(allocator, &.{ 1, 2, 3 });
    defer allocator.free(counts);
    try std.testing.expectEqualSlices(u32, &.{ 1, 2, 3, 1, 2, 3 }, counts);
}

test "parse valid, empty, invalid, and overflowing counts" {
    try std.testing.expectEqual(@as(u32, 42), try parseCount("42"));
    try std.testing.expectEqual(@as(u32, 4294967295), try parseCount("4294967295"));
    try std.testing.expectError(error.Empty, parseCount(""));
    try std.testing.expectError(error.Invalid, parseCount("nope"));
    try std.testing.expectError(error.Invalid, parseCount("4294967296"));
}

test "caller owns returned counts" {
    try checkDuplicateCounts(std.testing.allocator);
}

test "empty input yields an empty owned slice" {
    const allocator = std.testing.allocator;
    const counts = try duplicateCounts(allocator, &.{});
    defer allocator.free(counts);
    try std.testing.expectEqual(@as(usize, 0), counts.len);
}

test "partial allocation is cleaned up on failure" {
    try std.testing.checkAllAllocationFailures(std.testing.allocator, checkDuplicateCounts, .{});
}
