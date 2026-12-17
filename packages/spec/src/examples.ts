import { STRATEGY_RUNTIME_ABI_VERSION as abi } from "./versions.js"
import { rustIO, zigIO } from "./wasi-example-io.js"

export const exampleIds = [
  "skeleton",
  "minimal",
  "objective",
  "memory",
  "grid",
] as const
export type ExampleId = (typeof exampleIds)[number]
export type ExampleLanguage = "typescript" | "python" | "rust" | "zig"
export const examples = {
  skeleton: {
    label: "Empty skeleton · incomplete",
    description: "Fill in both callback bodies before running or submitting.",
  },
  minimal: {
    label: "Minimal Strategy",
    description:
      "Return no explicit orders and WAIT for one Cycle. The engine fills required slots in Soldier number order without objectives.",
  },
  objective: {
    label: "Objective delivery",
    description:
      "Send a zero signal to one ACTIVE Soldier. Copy the delivered objective into the playground to see its signal in SoldierMemory. Automatic fills have no objective and return null here.",
  },
  memory: {
    label: "Persistent memory",
    description:
      "Each memory starts at null. Each call returns true unless the previous value was true. Try the returned boolean as the next input. StrategyMemory belongs to one player and SoldierMemory to one Soldier.",
  },
  grid: {
    label: "Awareness Grid",
    description:
      "Return the contents of cell 7, one square above the center, as SoldierMemory. Change the board or a synthetic cell and compare.",
  },
} as const
export const exampleMenu = exampleIds.map((id) => ({
  id,
  ...examples[id],
  runnable: id !== "skeleton",
}))

function typescript(id: ExampleId) {
  if (id === "skeleton")
    return `// Incomplete. Add both returns. These types show a subset of Author v1.
type JSONValue = null | boolean | number | string | JSONValue[] | { [k: string]: JSONValue }
type Objective = { targetX: number, targetY: number, signal: number }
type Commander = { mySoldiers: { id: string, status: string }[], activationCount: number, strategyMemory: JSONValue }
type Brain = { objective?: Objective, soldierMemory: JSONValue, awarenessGrid: { cells: { contents: string }[] } }
type Order = { soldierId: string, objective?: Objective }
type Action = { type: "MOVE" | "TURN", direction: "UP" | "DOWN" | "LEFT" | "RIGHT" } | { type: "WAIT" | "TURN_TO_STONE" }

export default {
  selectActivations(input: Commander): { activationOrders: Order[], strategyMemory: JSONValue } {
    // TODO
  },
  soldierBrain(input: Brain): { action: Action, soldierMemory: JSONValue } {
    // TODO
  }
}`
  const selection =
    id === "objective"
      ? `const s = input.mySoldiers.find(s => s.status === "ACTIVE")
    const { minX, minY } = input.board.bounds
    const objective = { targetX: minX, targetY: minY, signal: 0 }
    return { activationOrders: s ? [{ soldierId: s.id, objective }] : [], strategyMemory: null }`
      : `return { activationOrders: [], strategyMemory: ${id === "memory" ? "input.strategyMemory !== true" : "null"} }`
  const memory = {
    minimal: "null",
    objective: "input.objective?.signal ?? null",
    memory: "input.soldierMemory !== true",
    grid: "input.awarenessGrid.cells[7].contents",
  }[id]
  return `export default {
  selectActivations(input) {
    ${selection}
  },
  soldierBrain(input) {
    return { action: { type: "WAIT" }, soldierMemory: ${memory} }
  }
}`
}

function python(id: ExampleId) {
  if (id === "skeleton")
    return `# Incomplete. Add both returns.
def select_activations(input: dict) -> dict:
    pass

def soldier_brain(input: dict) -> dict:
    pass`
  const selection =
    id === "objective"
      ? `bounds = input["board"]["bounds"]
    objective = {"targetX": bounds["minX"], "targetY": bounds["minY"], "signal": 0}
    active = [s for s in input["mySoldiers"] if s["status"] == "ACTIVE"]
    orders = [{"soldierId": s["id"], "objective": objective} for s in active[:1]]
    return {"activationOrders": orders, "strategyMemory": None}`
      : `return {"activationOrders": [], "strategyMemory": ${id === "memory" ? 'input["strategyMemory"] is not True' : "None"}}`
  const memory = {
    minimal: "None",
    objective: 'input.get("objective", {}).get("signal")',
    memory: 'input["soldierMemory"] is not True',
    grid: 'input["awarenessGrid"]["cells"][7]["contents"]',
  }[id]
  return `def select_activations(input):
    ${selection}

def soldier_brain(input):
    return {"action": {"type": "WAIT"}, "soldierMemory": ${memory}}`
}

// WASI examples read only the compact engine fields used in the demonstration.
function rust(id: ExampleId) {
  const objective = id === "objective"
  const header = objective ? rustIO : "use std::io::{self, Read};"
  const memory = {
    skeleton: "todo!()",
    minimal: '"null"',
    grid: String.raw`input.split(r#""contents":""#).nth(8).unwrap().split('"').next().map(|s| format!(r#""{}""#,s)).unwrap()`,
    memory: `if input.contains(r#""soldierMemory":true"#) { "false" } else { "true" }`,
    objective: `if let Some((_, order)) = input.split_once(r#""objective":{"#) {
            number(order, r#""signal":"#)
        } else { "null" }`,
  }[id]
  const commander =
    id === "skeleton"
      ? "todo!()"
      : objective
        ? `let orders = match first_active(&input) {
            Some(id) => format!(r#"{{"soldierId":"{}","objective":{{"targetX":{},"targetY":{},"signal":0}}}}"#,
                id, number(&input, r#""minX":"#), number(&input, r#""minY":"#)),
            None => String::new(),
        };
        format!(r#"{{"activationOrders":[{}],"strategyMemory":null}}"#,orders)`
        : `let memory = ${id === "memory" ? 'if input.contains(r#""strategyMemory":true"#) { "false" } else { "true" }' : '"null"'};
        format!(r#"{{"activationOrders":[],"strategyMemory":{}}}"#,memory)`
  return `${header}
${
  objective
    ? `
fn number<'a>(input: &'a str, key: &str) -> &'a str {
    input.split_once(key).unwrap().1.split([',','}']).next().unwrap()
}
`
    : ""
}
fn main() {
    let mut input = String::new();
    io::stdin().read_to_string(&mut input).unwrap();
    let value: String = if input.contains(r#""methodName":"soldierBrain""#) {
        ${
          id === "skeleton"
            ? "todo!()"
            : `let memory = ${memory};
        format!(r#"{{"action":{{"type":"WAIT"}},"soldierMemory":{}}}"#,memory)`
        }
    } else {
        ${commander}
    };
    println!(r#"{{"ok":true,"abiVersion":"${abi}","value":{}}}"#,value);
}`
}

function zig(id: ExampleId) {
  const objective = id === "objective"
  const header = objective
    ? zigIO
    : zigIO.slice(0, zigIO.indexOf("fn firstActive")).trimEnd()
  const memory = {
    skeleton: "unreachable;",
    minimal: 'write("null");',
    memory: String.raw`write(if (find(input,"\"soldierMemory\":true") == null) "true" else "false");`,
    objective: String.raw`if (find(input,"\"objective\":{")) |start| {
            writeNumber(input[start..], "\"signal\":");
        } else write("null");`,
    grid: String.raw`const key = "\"contents\":\"";
        var next = input;
        for (0..8) |_| next = next[(find(next,key).? + key.len)..];
        write("\"");
        write(next[0..find(next,"\"").?]);
        write("\"");`,
  }[id]
  const commander =
    id === "skeleton"
      ? "// TODO\n        unreachable;"
      : objective
        ? String.raw`write("\"activationOrders\":[");
        if (firstActive(input)) |soldier| {
            write("{\"soldierId\":\"");
            write(soldier);
            write("\",\"objective\":{\"targetX\":");
            writeNumber(input, "\"minX\":");
            write(",\"targetY\":");
            writeNumber(input, "\"minY\":");
            write(",\"signal\":0}}");
        }
        write("],\"strategyMemory\":null");`
        : String.raw`write("\"activationOrders\":[],\"strategyMemory\":");
        ${id === "memory" ? String.raw`write(if (find(input,"\"strategyMemory\":true") == null) "true" else "false");` : 'write("null");'}`
  return String.raw`${header}
${
  objective
    ? `
fn writeNumber(input: []const u8, key: []const u8) void {
    const tail = input[(find(input,key).? + key.len)..];
    var n: usize = 0;
    while (n < tail.len and tail[n] >= '0' and tail[n] <= '9') n += 1;
    write(tail[0..n]);
}
`
    : ""
}
export fn _start() void {
    var buf: [65536]u8 = undefined;
    var size: usize = 0;
    while (size < buf.len) {
        const row = In{ .buf = buf[size..].ptr, .len = buf.len - size };
        var n: usize = 0;
        if (fd_read(0, &row, 1, &n) != 0 or n == 0) break;
        size += n;
    }
    const input = buf[0..size];
    write("{\"ok\":true,\"abiVersion\":\"${abi}\",\"value\":{");
    if (find(input,"\"methodName\":\"soldierBrain\"") != null) {
        ${
          id === "skeleton"
            ? "// TODO\n        unreachable;"
            : String.raw`write("\"action\":{\"type\":\"WAIT\"},\"soldierMemory\":");
        ${memory}`
        }
    } else {
        ${commander}
    }
    write("}}\n");
}`
}

export function exampleSource(id: ExampleId, language: ExampleLanguage) {
  const comment = language === "python" ? "# " : "// "
  return (
    comment +
    examples[id].description +
    "\n" +
    comment +
    "Memory starts at null. Automatic fills receive no objective.\n" +
    { typescript, python, rust, zig }[language](id)
  )
}
