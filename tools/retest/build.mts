// Offline, operator-only analysis of the interrupted October run. No driver,
// Strategy, holdout or result publisher is called here.
import {
  constants,
  closeSync,
  fstatSync,
  openSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import {
  resolveAction,
  resolveTurnToStone,
} from "../../packages/engine/src/movement.js"
import { checkImmediateMatchEnd } from "../../packages/engine/src/outcome.js"
import { MAX_ACTIVATION_CYCLES } from "../../packages/spec/src/constants.js"
import { resolveBackstabBoundary } from "../../packages/engine/src/backstab.js"
import type {
  GameState,
  TransitionEventSummary,
} from "../../packages/engine/src/types.js"
import { labRoot } from "../../packages/strategy-lab/src/contracts.js"
import {
  decodeLeanReplay,
  leanBytesRoot,
} from "../../packages/strategy-lab/src/league/lean-experiment.js"

const dir = fileURLToPath(new URL("../../.strategy-lab/", import.meta.url))
const store = resolve(dir, "lean-baseline-continuation-20261017-v13")
function check(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new Error("Retest: " + reason)
}
function input(name: string, max: number) {
  const path = resolve(store, name)
  check(
    path.startsWith(store + "/") && realpathSync(path) === path,
    "Unexpected input path",
  )
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const s = fstatSync(fd)
    check(
      s.isFile() &&
        s.nlink === 1 &&
        s.size <= max &&
        s.uid === process.getuid?.(),
      "Invalid recording file",
    )
    return readFileSync(fd)
  } finally {
    closeSync(fd)
  }
}

const directions = ["UP", "RIGHT", "DOWN", "LEFT"] as const
const actions = [
  ...directions.map((direction) => ({ type: "MOVE" as const, direction })),
  ...directions.map((direction) => ({ type: "TURN" as const, direction })),
  { type: "TURN_TO_STONE" as const },
]
const labels = new Map([
  ["PUSH_RESOLVED", "Push"],
  ["BACKSTAB_RESOLVED", "Backstab"],
  ["CONTRACTION_RESOLVED", "Contraction"],
  ["SOLDIER_FELL", "FALLEN"],
  ["SOLDIER_STONED", "STONE"],
  ["MOVE_ADVANCED", "Advance"],
  ["MOVE_BLOCKED", "Blocked"],
  ["PUSH_BLOCKED", "Push blocked"],
  ["TURN_RESOLVED", "Turn"],
  ["MATCH_ENDED", "Match end"],
])
const describe = (events: TransitionEventSummary[]) => [
  ...new Set(events.flatMap((e) => labels.get(e.type) ?? [])),
]
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

type Transition = {
  beforeState: GameState
  afterState: GameState
  events: TransitionEventSummary[]
}
function project(data: unknown[], winner: string) {
  const [last, ...rest] = data as [
    { kind: string; value: GameState },
    ...{ kind: string; value: Transition }[],
  ]
  check(last.kind === "final-state" && rest.length > 0, "Missing final state")
  const first = rest[0]!.value.beforeState
  const owners = (["top", "bottom"] as const).map(
    (side) => first.players.find((p) => p.side === side)?.id,
  )
  check(owners[0] && owners[1] && owners[0] !== owners[1], "Invalid sides")
  const ids = owners.flatMap((owner, i) =>
    Array.from({ length: 8 }, (_, x) => {
      const u = first.soldiers.find(
        (s) => s.position?.x === x + 2 && s.position.y === (i ? 11 : 0),
      )
      check(
        u &&
          u.ownerPlayerId === owner &&
          u.status === "ACTIVE" &&
          u.facing === (i ? "UP" : "DOWN"),
        "Unexpected starting rank",
      )
      return u.id
    }),
  )
  check(new Set(ids).size === 16 && first.bounds.minX === 0, "Invalid start")
  function board(s: GameState) {
    const { minX: k, minY, maxX, maxY } = s.bounds
    check(
      Number.isInteger(k) &&
        k >= 0 &&
        k <= 5 &&
        minY === k &&
        maxX === 11 - k &&
        maxY === maxX &&
        s.terrainStones.length === 0,
      "Unexpected arena",
    )
    check(
      s.soldiers.length === 16 &&
        Number.isSafeInteger(s.phaseNumber) &&
        Number.isSafeInteger(s.roundNumber),
      "Invalid board",
    )
    const used = new Set<number>()
    const units = ids.map((id, index) => {
      const u = s.soldiers.find((unit) => unit.id === id)
      check(
        u && u.ownerPlayerId === owners[index < 8 ? 0 : 1],
        "Invalid Soldier",
      )
      if (u.status === "FALLEN") {
        check(u.position === null, "FALLEN on board")
        return null
      }
      check(
        u.position && (u.status === "ACTIVE" || u.status === "STONE"),
        "Invalid status",
      )
      const { x, y } = u.position
      const d =
        u.status === "STONE" ? 4 : u.facing ? directions.indexOf(u.facing) : -1
      check(
        [x, y].every((n) => Number.isInteger(n) && n >= k && n <= maxX) &&
          d >= 0 &&
          !used.has(y * 12 + x),
        "Invalid square",
      )
      used.add(y * 12 + x)
      return [x, y, d]
    })
    return { phase: s.phaseNumber, round: s.roundNumber, inset: k, units }
  }
  type Choice = { units: ReturnType<typeof board>["units"]; events: string[] }
  type Frame = ReturnType<typeof board> & {
    events: string[]
    actor?: number
    action?: number
    choices?: Choice[]
  }
  const frames: Frame[] = [{ ...board(first), events: ["Start"] }]
  let previous = first
  const advances = new Set<string>()
  for (const { kind, value: t } of rest) {
    check(
      kind === "transition" && same(t.beforeState, previous),
      "Discontinuous recording",
    )
    const frame: Frame = { ...board(t.afterState), events: describe(t.events) }
    const emitted = t.events.find((e) => e.type === "ACTION_EMITTED")
    if (emitted) {
      const { soldierId, action } = emitted.payload as {
        soldierId: string
        action: { type: string; direction?: string }
      }
      const actor = ids.indexOf(soldierId)
      const index = actions.findIndex(
        (a) =>
          a.type === action.type &&
          ("direction" in a ? a.direction : undefined) === action.direction,
      )
      check(
        actor >= 0 &&
          index >= 0 &&
          previous.soldiers.find((u) => u.id === soldierId)?.status ===
            "ACTIVE",
        "Invalid recorded Action",
      )
      const activation = emitted.context?.activationId,
        cycle = emitted.context?.cycleIndex
      check(
        typeof activation === "string" &&
          typeof cycle === "number" &&
          Number.isInteger(cycle) &&
          cycle >= 0 &&
          cycle < MAX_ACTIVATION_CYCLES,
        "Invalid Cycle",
      )
      const advanced = advances.has(activation)
      frame.actor = actor
      frame.action = index
      frame.choices = actions.map((a) => {
        const move = resolveAction(previous, soldierId, a, { advanced })
        const scan = resolveBackstabBoundary(move.state, "cycle-end")
        // Mirror the visible effect of kernel/step.ts closeSlot only when the
        // Activation ends here. No later scheduling or decisions are inferred.
        const closes =
          move.terminalReason !== undefined ||
          cycle + 1 === MAX_ACTIVATION_CYCLES
        const stone =
          closes &&
          !advanced &&
          !move.advanced &&
          !checkImmediateMatchEnd(scan.state) &&
          scan.state.soldiers.some(
            (u) => u.id === soldierId && u.status === "ACTIVE",
          )
        const state = stone
          ? resolveTurnToStone(scan.state, soldierId).state
          : scan.state
        const events = describe([...move.events, ...scan.events])
        if (stone) events.push("No Advance → STONE")
        return { units: board(state).units, events }
      })
      check(
        same(frame.choices[index]!.units, frame.units),
        "Recorded Action diverged",
      )
      if (t.events.some((e) => e.type === "MOVE_ADVANCED"))
        advances.add(activation)
    }
    frames.push(frame)
    previous = t.afterState
  }
  // The final summary can list players in a different order. Join by ID.
  check(
    same(board(last.value), board(previous)) &&
      previous.phase === "COMPLETE" &&
      same(last.value.outcome, previous.outcome),
    "Final board mismatch",
  )
  check(
    (winner === "top" || winner === "bottom") &&
      previous.outcome?.type === "WIN" &&
      previous.outcome.winnerPlayerId === owners[winner === "top" ? 0 : 1],
    "Outcome mismatch",
  )
  return frames
}

// Roles come from the four fixed, condition-zero slots of the original schedule.
const titles = new Map([
  [0, ["Opening trial", "Cold opponent", "Tactical draft"]],
  [8, ["Initial pairing", "Teacher", "Tactical"]],
  [12, ["Counter training", "Teacher", "Response draft"]],
  [20, ["Trained counter", "Tactical", "Trained response"]],
])
function collect() {
  const ledger = input("ledger.ndjson", 65536)
  const allocation = input("allocation.json", 65536)
  check(
    leanBytesRoot(ledger) ===
      "sha256:b71273e9dff1374ca52b1dc7cf25f4426e5001b8cca12b28c3d4f8b708823d67",
    "Wrong ledger",
  )
  check(
    leanBytesRoot(allocation) ===
      "sha256:ac1dc2fcc8968682325efbba99a1e8b26da6da07d2ec83edc95f0d82caa1266f",
    "Wrong allocation",
  )
  const a = JSON.parse(allocation.toString())
  const rows = ledger
    .toString()
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
  const samples = []
  check(
    rows.length === 76 &&
      rows.at(-1).kind === "stop" &&
      rows.at(-1).reason === "failure",
    "Unexpected run end",
  )
  for (let i = 0; i < 25; i++) {
    const [start, terminal, resource] = rows.slice(i * 3, i * 3 + 3)
    const { root, ...charge } = start.charge
    check(
      start.kind === "charge" &&
        charge.ordinal === i &&
        charge.allocationRoot === a.root &&
        charge.slotRoot === a.slots[i].root &&
        root === labRoot("lean-slot-charge-v1", charge),
      "Charge mismatch",
    )
    check(
      terminal.kind === "terminal" &&
        terminal.chargeRoot === root &&
        terminal.record.classification === "success" &&
        terminal.record.cleanupComplete &&
        resource.kind === "resource",
      "Terminal mismatch",
    )
    const labels = titles.get(i)
    check(Boolean(labels) === Boolean(terminal.replay), "Sample mismatch")
    if (!labels) continue
    check(
      a.slots[i].condition === 0 && a.sampleSlotRoots.includes(charge.slotRoot),
      "Unexpected sample",
    )
    const data = decodeLeanReplay(
      terminal.replay,
      input(root.slice(7) + ".gz", 524288),
      20_000_000,
    )
    const winner = terminal.record.outcome
    const [title, top, bottom] = labels
    samples.push({ title, top, bottom, winner, frames: project(data, winner) })
  }
  return samples
}

try {
  const samples = collect()
  const count = samples.map((s) => s.frames.filter((f) => f.choices).length)
  check(same(count, [431, 480, 419, 396]), "Missing Actions")
  console.log(
    "Verified four board sequences and recorded Action previews:",
    count,
  )
  if (!process.argv.includes("--check")) {
    const html = readFileSync(new URL("board.html", import.meta.url), "utf8")
    check(html.split("__SAMPLES__").length === 2, "Missing template")
    const output = resolve(dir, "Cowards-Game-Retest.html")
    const json = JSON.stringify(samples).replaceAll("<", "\\u003c")
    writeFileSync(
      output,
      html.replace("__SAMPLES__", () => json),
      { flag: "wx", mode: 0o600 },
    )
    console.log(output)
  }
} catch (e) {
  console.error(
    e instanceof Error && e.message.startsWith("Retest: ")
      ? e.message
      : "Cannot build private retest. Check the local sample files and output destination.",
  )
  process.exitCode = 1
}
