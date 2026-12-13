import { STRATEGY_RUNTIME_ABI_VERSION } from "@cowards/spec"

// Editable examples for the loopback Workshop only. The pinned contract
// examples stay unchanged, including their historical selection behavior.
export const practiceRustSource = String.raw`use std::io::{self, Read};

fn first_active(input: &str) -> Option<&str> {
    // The engine supplies compact JSON. Only read IDs in mySoldiers.
    let soldiers = input.split_once(r#""mySoldiers":["#)?.1.split(']').next()?;
    for soldier in soldiers.split("},{") {
        if soldier.contains(r#""status":"ACTIVE""#) {
            return soldier.split_once(r#""id":""#)?.1.split('"').next();
        }
    }
    None
}

fn main() {
    let mut input = String::new();
    io::stdin().read_to_string(&mut input).unwrap();
    let value = if input.contains(r#""methodName":"soldierBrain""#) {
        // Try one Advance, then choose STONE.
        let action = if input.contains(r#""cycleIndex":0"#) {
            if input.contains(r#""facing":"DOWN""#) {
                r#"{"type":"MOVE","direction":"DOWN"}"#
            } else {
                r#"{"type":"MOVE","direction":"UP"}"#
            }
        } else {
            r#"{"type":"TURN_TO_STONE"}"#
        };
        format!(r#"{{"action":{},"soldierMemory":null}}"#, action)
    } else {
        let order = match first_active(&input) {
            Some(id) => format!(r#"{{"soldierId":"{}"}}"#, id),
            None => String::new(),
        };
        format!(r#"{{"activationOrders":[{}],"strategyMemory":null}}"#, order)
    };
    println!(r#"{{"ok":true,"abiVersion":"${STRATEGY_RUNTIME_ABI_VERSION}","value":{}}}"#, value);
}`

export const practiceZigSource = String.raw`const In = extern struct { buf: [*]u8, len: usize };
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
}

export fn _start() void {
    var buf: [32768]u8 = undefined;
    var size: usize = 0;
    while (size < buf.len) {
        const row = In{ .buf = buf[size..].ptr, .len = buf.len - size };
        var n: usize = 0;
        if (fd_read(0, &row, 1, &n) != 0 or n == 0) break;
        size += n;
    }
    const input = buf[0..size];
    write("{\"ok\":true,\"abiVersion\":\"${STRATEGY_RUNTIME_ABI_VERSION}\",\"value\":{");
    if (find(input, "\"methodName\":\"soldierBrain\"") != null) {
        // Try one Advance, then choose STONE.
        write("\"action\":");
        if (find(input, "\"cycleIndex\":0") != null) {
            if (find(input, "\"facing\":\"DOWN\"") != null) {
                write("{\"type\":\"MOVE\",\"direction\":\"DOWN\"}");
            } else {
                write("{\"type\":\"MOVE\",\"direction\":\"UP\"}");
            }
        } else {
            write("{\"type\":\"TURN_TO_STONE\"}");
        }
        write(",\"soldierMemory\":null");
    } else {
        write("\"activationOrders\":[");
        if (firstActive(input)) |id| {
            write("{\"soldierId\":\"");
            write(id);
            write("\"}");
        }
        write("],\"strategyMemory\":null");
    }
    write("}}\n");
}`
