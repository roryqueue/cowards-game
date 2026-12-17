// Editable compact JSON helpers shared by the local WASI starters.
export const rustIO = String.raw`use std::io::{self, Read};

fn first_active(input: &str) -> Option<&str> {
    // The engine supplies compact JSON. Only read IDs in mySoldiers.
    let soldiers = input.split_once(r#""mySoldiers":["#)?.1.split(']').next()?;
    for soldier in soldiers.split("},{") {
        if soldier.contains(r#""status":"ACTIVE""#) {
            return soldier.split_once(r#""id":""#)?.1.split('"').next();
        }
    }
    None
}`

export const zigIO = String.raw`const In = extern struct { buf: [*]u8, len: usize };
const Out = extern struct { buf: [*]const u8, len: usize };
extern "wasi_snapshot_preview1" fn fd_read(u32, *const In, usize, *usize) u16;
extern "wasi_snapshot_preview1" fn fd_write(u32, *const Out, usize, *usize) u16;

fn write(bytes: []const u8) void {
    var written: usize = 0;
    const row = Out{ .buf = bytes.ptr, .len = bytes.len };
    _ = fd_write(1, &row, 1, &written);
}

fn find(text: []const u8, key: []const u8) ?usize {
    var i: usize = 0;
    while (i + key.len <= text.len) : (i += 1) {
        var j: usize = 0;
        while (j < key.len and text[i+j] == key[j]) : (j += 1) {}
        if (j == key.len) return i;
    }
    return null;
}

fn firstActive(input: []const u8) ?[]const u8 {
    // Only inspect the engine's compact mySoldiers array.
    const key = "\"mySoldiers\":[";
    const start = (find(input, key) orelse return null) + key.len;
    var rows = input[start..];
    rows = rows[0..(find(rows, "]") orelse return null)];
    while (rows.len != 0) {
        const end = find(rows, "},{") orelse rows.len;
        const soldier = rows[0..end];
        if (find(soldier, "\"status\":\"ACTIVE\"") != null) {
            const id = "\"id\":\"";
            const value = soldier[((find(soldier, id) orelse return null) + id.len)..];
            return value[0..(find(value, "\"") orelse return null)];
        }
        if (end == rows.len) break;
        rows = rows[end+3..];
    }
    return null;
}`
