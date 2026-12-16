import { STRATEGY_RUNTIME_ABI_VERSION } from "@cowards/spec"

// Editable examples for the loopback Workshop only. The pinned contract
// examples stay unchanged, including their historical selection behavior.
const rustIO = String.raw`use std::io::{self, Read};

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
export const practiceRustSource = String.raw`${rustIO}

fn main() {
    let mut input = String::new();
    io::stdin().read_to_string(&mut input).unwrap();
    let value = if input.contains(r#""methodName":"soldierBrain""#) {
        // Try one Advance, then choose STONE.
        let action = if input.contains(r#""cycleIndex":0"#) {
            if input.contains(r#""startingSide":"top""#) {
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

const zigIO = String.raw`const In = extern struct { buf: [*]u8, len: usize };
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
export const practiceZigSource = String.raw`${zigIO}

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
            if (find(input, "\"startingSide\":\"top\"") != null) {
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

// Only the lead Scout gets a signal. Automatic selections default to signal 0.
// Each Soldier approaches (5,5), which survives every contraction on both
// arenas. Signal 1 peeks right around vertical cover. Signal 2 faces it.
// The WASI examples read only these compact engine fields, not arbitrary JSON.
export const structuredExamples = {
  typescript: `export default {
  selectActivations(input) {
    const scout = input.mySoldiers.find(s => s.status === "ACTIVE")
    const objective = { targetX: 5, targetY: 5, signal: 1 }
    return {
      activationOrders: scout ? [{ soldierId: scout.id, objective }] : [],
      strategyMemory: null
    }
  },
  soldierBrain(input) {
    const { x, y } = input.self.position
    const { targetX, targetY, signal } = input.objective ?? { targetX: 5, targetY: 5, signal: 0 }
    const dx = y === targetY ? Math.sign(targetX - x) : 0
    const dy = Math.sign(targetY - y)
    const direction = dy < 0 ? "UP" : dy > 0 ? "DOWN" : dx < 0 ? "LEFT" : "RIGHT"
    // Look up or down the file, including when we reach the target row.
    const cells = input.awarenessGrid.cells
    const blind = dy <= 0 && cells[2].contents === "UNKNOWN" ? "UP" :
      dy >= 0 && cells[22].contents === "UNKNOWN" ? "DOWN" : null
    if (blind && signal !== 0) {
      // 1: peek right if safe. Try 2 to face the stone instead.
      const peek = signal === 1 && cells[13].contents === "EMPTY" &&
        input.self.lastSuccessfulMoveDirection !== "LEFT"
      const action = peek ? { type: "MOVE", direction: "RIGHT" } :
        { type: "TURN", direction: blind }
      return { action, soldierMemory: null }
    }
    const next = cells.find(c => c.dx === dx && c.dy === dy)
    const wait = (!dx && !dy) || (signal !== 0 && next.contents !== "EMPTY")
    return { action: { type: wait ? "TURN" : "MOVE", direction }, soldierMemory: null }
  }
}`,
  python: `def select_activations(input):
    active = [s for s in input["mySoldiers"] if s["status"] == "ACTIVE"]
    order = {"targetX": 5, "targetY": 5, "signal": 1}
    orders = [{"soldierId": s["id"], "objective": order} for s in active[:1]]
    return {"activationOrders": orders, "strategyMemory": None}


def soldier_brain(input):
    p = input["self"]["position"]
    order = input.get("objective") or {"targetX": 5, "targetY": 5, "signal": 0}
    x = order["targetX"] - p["x"]
    y = order["targetY"] - p["y"]
    # 1: peek right if safe. Try 2 to face the stone instead.
    cells = input["awarenessGrid"]["cells"]
    blind = None
    if y <= 0 and cells[2]["contents"] == "UNKNOWN":
        blind = "UP"
    elif y >= 0 and cells[22]["contents"] == "UNKNOWN":
        blind = "DOWN"
    if blind and order["signal"] != 0:
        peek = (order["signal"] == 1 and cells[13]["contents"] == "EMPTY"
                and input["self"]["lastSuccessfulMoveDirection"] != "LEFT")
        action = {"type": "MOVE", "direction": "RIGHT"} if peek else {"type": "TURN", "direction": blind}
        return {"action": action, "soldierMemory": None}
    if y:
        direction, index = ("UP", 7) if y < 0 else ("DOWN", 17)
    else:
        direction, index = ("LEFT", 11) if x < 0 else ("RIGHT", 13)
    blocked = cells[index]["contents"] != "EMPTY"
    wait = (not x and not y) or (order["signal"] != 0 and blocked)
    action = {"type": "TURN" if wait else "MOVE", "direction": direction}
    return {"action": action, "soldierMemory": None}`,
  rust: String.raw`${rustIO}

fn main() {
    let mut input = String::new();
    io::stdin().read_to_string(&mut input).unwrap();
    let value = if input.contains(r#""methodName":"soldierBrain""#) {
        let number = |key: &str| -> i32 {
            let rest = input.split_once(key).unwrap().1;
            rest.split([',','}']).next().unwrap().parse().unwrap()
        };
        let advised = input.contains(r#""objective":{"#);
        let x = (if advised { number(r#""targetX":"#) } else { 5 }) - number(r#""x":"#);
        let y = (if advised { number(r#""targetY":"#) } else { 5 }) - number(r#""y":"#);
        let (direction, index) = if y < 0 { ("UP",7) } else if y > 0 { ("DOWN",17) }
            else if x < 0 { ("LEFT",11) } else { ("RIGHT",13) };
        // 1: peek right if safe. Try 2 to face the stone instead.
        let cell = |i: usize| input.split(r#""contents":""#).nth(i+1).unwrap();
        let signal = if advised { number(r#""signal":"#) } else { 0 };
        let up = y <= 0 && cell(2).starts_with("UNKNOWN");
        let down = y >= 0 && cell(22).starts_with("UNKNOWN");
        let (direction, wait) = if signal != 0 && (up || down) {
            let peek = signal == 1 && cell(13).starts_with("EMPTY") &&
                !input.contains(r#""lastSuccessfulMoveDirection":"LEFT""#);
            (if peek { "RIGHT" } else if up { "UP" } else { "DOWN" }, !peek)
        } else {
            (direction, (x==0 && y==0) || (signal!=0 && !cell(index).starts_with("EMPTY")))
        };
        let kind = if wait { "TURN" } else { "MOVE" };
        format!(r#"{{"action":{{"type":"{}","direction":"{}"}},"soldierMemory":null}}"#,kind,direction)
    } else {
        let order = match first_active(&input) {
            Some(id) => format!(r#"{{"soldierId":"{}","objective":{{"targetX":5,"targetY":5,"signal":1}}}}"#,id),
            None => String::new(),
        };
        format!(r#"{{"activationOrders":[{}],"strategyMemory":null}}"#,order)
    };
    println!(r#"{{"ok":true,"abiVersion":"${STRATEGY_RUNTIME_ABI_VERSION}","value":{}}}"#,value);
}`,
  zig: String.raw`${zigIO}

fn after(text: []const u8, key: []const u8) []const u8 {
    return text[(find(text,key).? + key.len)..];
}

fn number(text: []const u8, key: []const u8) i32 {
    var n: i32 = 0;
    for (after(text,key)) |c| {
        if (c < '0' or c > '9') break;
        n = n*10 + (c-'0');
    }
    return n;
}

fn cell(input: []const u8, index: usize, value: []const u8) bool {
    var next = input;
    for (0..index+1) |_| next = after(next,"\"contents\":\"");
    return (find(next,value) orelse 1) == 0;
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
    if (find(input,"\"methodName\":\"soldierBrain\"") != null) {
        const advised = find(input,"\"objective\":{") != null;
        const x = (if (advised) number(input,"\"targetX\":") else 5) - number(input,"\"x\":");
        const y = (if (advised) number(input,"\"targetY\":") else 5) - number(input,"\"y\":");
        const index: usize = if (y<0) 7 else if (y>0) 17 else if (x<0) 11 else 13;
        const dir: []const u8 = if (y<0) "UP" else if (y>0) "DOWN" else if (x<0) "LEFT" else "RIGHT";
        // 1: peek right if safe. Try 2 to face the stone instead.
        const signal = if (advised) number(input,"\"signal\":") else 0;
        const up = y <= 0 and cell(input,2,"UNKNOWN");
        const down = y >= 0 and cell(input,22,"UNKNOWN");
        const blind = signal != 0 and (up or down);
        const peek = signal == 1 and cell(input,13,"EMPTY") and
            find(input,"\"lastSuccessfulMoveDirection\":\"LEFT\"") == null;
        const wait = if (blind) !peek else (x==0 and y==0) or
            (signal!=0 and !cell(input,index,"EMPTY"));
        const direction: []const u8 = if (!blind) dir else if (peek) "RIGHT" else if (up) "UP" else "DOWN";
        write("\"action\":{\"type\":\"");
        write(if (wait) "TURN" else "MOVE");
        write("\",\"direction\":\"");
        write(direction);
        write("\"},\"soldierMemory\":null");
    } else {
        write("\"activationOrders\":[");
        if (firstActive(input)) |id| {
            write("{\"soldierId\":\"");
            write(id);
            write("\",\"objective\":{\"targetX\":5,\"targetY\":5,\"signal\":1}}");
        }
        write("],\"strategyMemory\":null");
    }
    write("}}\n");
}`,
}
