import {
  ARENA_CATALOG_VERSION_V1_37,
  CANONICAL_ARENA_CATALOG_V1_37,
  createSetScenarioV137,
} from "@cowards/spec"

export const defenders = ["center-turtle", "escape-artist"] as const
export const pursuers = ["aggro-chaser", "backstab-hunter"] as const
export const probes = ["separate", "approach"] as const
export const contactProbes = ["separate-contact", "approach-contact"] as const
export const challengers = ["citadel", "flanker", "press"] as const
export const field = [...challengers, "anchor", "scout", "pincer"] as const
export const extended = [...field, "warden", "relay"] as const
export const crossChallengers = ["harrier", "bastion", "tempo"] as const
export const relayVariants = ["relay", "relay-open"] as const
// Preserve the field's entrant order. Each pair is [filter on, filter off].
export const pinPairs = [
  ["citadel-pin", "citadel"],
  ["flanker-pin", "flanker"],
  ["press-pin", "press"],
  relayVariants,
] as const
export const pinOpponents = ["anchor", "scout", "pincer", "warden"] as const
export const newRivals = ["orbit", "vice", "haven"] as const
export const wideField = [...extended, ...newRivals] as const
export type Entrant = (typeof wideField)[number]
export const styles = {
  position: ["citadel", "anchor"],
  pursuit: ["flanker", "scout"],
  pressure: ["press", "pincer"],
} as const satisfies Record<string, readonly [Entrant, Entrant]>
// Declare the groups of interest before comparing all pairs and trios.
export const wideGroups = {
  position: [...styles.position, "haven"],
  pursuit: [...styles.pursuit, "orbit"],
  pressure: [...styles.pressure, "vice"],
  newcomers: newRivals,
} as const
export const sentinels = ["sentinel", "sentinel-v2"] as const
export const isolated = ["priority-only", "movement-only"] as const
export const references = [
  "sentinel",
  "center-turtle",
  "backstab-hunter",
] as const
const starters = [...defenders, ...pursuers]
type Starter = (typeof starters)[number]
export type Policy =
  | Starter
  | (typeof probes)[number]
  | (typeof contactProbes)[number]
  | Entrant
  | (typeof crossChallengers)[number]
  | (typeof pinPairs)[number][number]
  | "side-switch"
  | "switch"
  | "switch-v3"
  | (typeof sentinels)[number]
  | (typeof isolated)[number]

const pairs = [
  ...defenders.flatMap((a) => pursuers.map((b) => ({ a, b }))),
  ...probes.flatMap((a) => starters.map((b) => ({ a, b }))),
]

export const arenas = CANONICAL_ARENA_CATALOG_V1_37.arenas.filter(
  (arena) => arena.status === "active" && arena.schedulable,
)
export const player = (key: Policy) => "player:balance:" + key
const entrant = (key: Policy) => ({
  entrantKey: "balance:" + key,
  playerId: player(key),
})

// The kernel assigns initiative explicitly. Keep the seed constant throughout.
function makeSchedule(matchups: readonly { a: Policy; b: Policy }[]) {
  return matchups.flatMap(({ a, b }) =>
    arenas.flatMap((arena) => {
      const scenario = createSetScenarioV137({
        arenaCatalogVersion: ARENA_CATALOG_VERSION_V1_37,
        arenaSemanticGeometryHash: arena.semanticGeometryHash,
        entrantA: entrant(a),
        entrantB: entrant(b),
        baseSeed: "seed:balance:distance-v1",
      })
      return scenario.conditions.map((condition) => ({
        a,
        b,
        arena,
        condition,
        id: [a, b, arena.id, condition.ordinal].join("/"),
      }))
    }),
  )
}
export const schedule = makeSchedule(pairs)
export const contactSchedule = makeSchedule(
  ([...contactProbes, "sentinel"] as const).flatMap((a) =>
    starters.map((b) => ({ a, b })),
  ),
)
// The three reference opponents are fixed. Each unordered pair of
// challengers also gets exactly one set of eight positions.
export const challengeSchedule = makeSchedule([
  ...references.flatMap((b) => challengers.map((a) => ({ a, b }))),
  ...challengers.flatMap((a, i) =>
    challengers.slice(i + 1).map((b) => ({ a, b })),
  ),
])
// Keep the challengers in slot A to reproduce the original positions exactly.
export const recoverySchedule = makeSchedule(
  challengers.flatMap((a) => sentinels.map((b) => ({ a, b }))),
).map((trial) => ({ ...trial, measureRecovery: true }))
export const isolationSchedule = [
  ...makeSchedule(isolated.map((b) => ({ a: "press", b }))).map((trial) => ({
    ...trial,
    measureRecovery: true,
  })),
  ...recoverySchedule.filter((t) => t.a === "press"),
]
// Each unordered pair occurs once. The original three head-to-head series
// keep the same entrant order and condition IDs as the challenger study.
export const fieldSchedule = makeSchedule(
  field.flatMap((a, i) => field.slice(i + 1).map((b) => ({ a, b }))),
)
// Both additional opponents play everyone, including each other.
export const extendedSchedule = [
  ...fieldSchedule,
  ...makeSchedule(field.map((a) => ({ a, b: "warden" }))),
  ...makeSchedule(
    extended.filter((a) => a !== "relay").map((a) => ({ a, b: "relay" })),
  ),
]
// The two pure choices that avoided losses outside their own style in
// the original field. Read this targeted subset from Relay's perspective.
export const counterSchedule = extendedSchedule.filter(
  (t) => t.b === "relay" && (t.a === "pincer" || t.a === "flanker"),
)
export const switchSchedule = makeSchedule([
  { a: "pincer", b: "switch" },
  { a: "relay", b: "switch-v3" },
])
// Keep Relay in slot B to reuse all seven original series on Standard Cross.
const crossOpponents = [
  ...extended.filter((k) => k !== "relay"),
  ...crossChallengers,
]
const standardCross = (t: Trial) => t.arena.id === "arena:standard-cross:v1"
export const crossSchedule = makeSchedule(
  relayVariants.flatMap((b) => crossOpponents.map((a) => ({ a, b }))),
).filter(standardCross)
// A post-hoc counter belongs outside the paired comparison.
export const sideSchedule = makeSchedule(
  relayVariants.map((a) => ({ a, b: "side-switch" })),
).filter(standardCross)
function pinMatchup(key: Policy, opponent: Policy) {
  return key === "relay" || key === "relay-open"
    ? { a: opponent, b: key }
    : { a: key, b: opponent }
}
export const pinSchedule = makeSchedule(
  pinPairs.flatMap((pair) =>
    pair.flatMap((key) => pinOpponents.map((rival) => pinMatchup(key, rival))),
  ),
)
// Separately test counterplay against filtered Strategies only. Include
// the original Flanker on Smoke and Harrier on Standard Cross.
export const pinCounterSchedule = [
  ...pinSchedule.filter((t) =>
    pinPairs.some(([on]) => t.a === on || t.b === on),
  ),
  ...makeSchedule(
    pinPairs.flatMap(([on]) => [
      pinMatchup(on, "flanker"),
      pinMatchup(on, "harrier"),
    ]),
  ).filter((t) => {
    const rival = t.b === "relay" ? t.a : t.b
    return rival === (standardCross(t) ? "harrier" : "flanker")
  }),
]
export const rivalSchedule = [
  ...pinCounterSchedule,
  ...makeSchedule(
    newRivals.flatMap((rival) => pinPairs.map(([on]) => pinMatchup(on, rival))),
  ),
]
// Complete the round robin. Keep each newcomer in slot A against
// the original eight so the prior Relay series is unchanged.
export const wideSchedule = [
  ...extendedSchedule,
  ...makeSchedule(
    newRivals.flatMap((a, i) =>
      [...extended, ...newRivals.slice(i + 1)].map((b) => ({ a, b })),
    ),
  ),
]
// Only these four appeared in a trio that beat half when both players
// could choose by arena and side. Keep the extension out of the standings.
export const checkTargets = ["pincer", "relay", "orbit", "haven"] as const
export const checkRivals = ["citadel-pin", "flanker-pin", "press-pin"] as const
export const wideCheckSchedule = [
  ...wideSchedule,
  ...makeSchedule(
    checkRivals.flatMap((a) => checkTargets.map((b) => ({ a, b }))),
  ),
]
export function studySchedule(study = "pilot") {
  if (study === "pilot") return schedule
  if (study === "contact") return contactSchedule
  if (study === "challenge") return challengeSchedule
  if (study === "recovery") return recoverySchedule
  if (study === "isolation") return isolationSchedule
  if (study === "field") return fieldSchedule
  if (study === "extended") return extendedSchedule
  if (study === "wide") return wideSchedule
  if (study === "wide-check") return wideCheckSchedule
  if (study === "counter") return counterSchedule
  if (study === "switch") return switchSchedule
  if (study === "cross") return crossSchedule
  if (study === "side") return sideSchedule
  if (study === "pins") return pinSchedule
  if (study === "pin-counters") return pinCounterSchedule
  if (study === "pin-rivals") return rivalSchedule
  throw new Error("Unknown balance study")
}
export type Trial = (typeof schedule)[number] & { measureRecovery?: boolean }

// Both follow-up probes use this same branch even if contact is blocked.
// A Soldier that has already advanced can hold a safe facing instead of
// exposing its back to an adjacent enemy on an unnecessary retreat.
const contactResponse = `
    if (enemies.some(c => Math.abs(c.dx) + Math.abs(c.dy) === 1)) {
      const at = (x,y) => cells.find(c => c.dx === x && c.dy === y)
      const rear = enemies.map(c => {
        const facing = moves.find(m => m[0] === c.facing)
        return [c.dx - facing[1], c.dy - facing[2]]
      })
      let score = input.hasAdvancedThisActivation ? 1 : -1
      let move = null
      for (const [direction,x,y,reverse] of moves) {
        if (input.self.lastSuccessfulMoveDirection === reverse) continue
        const cell = at(x,y)
        let value = 0
        if (cell.contents === "ENEMY_ACTIVE") {
          if (cell.facing === direction || cell.facing === reverse) continue
          const beyond = at(2*x,2*y).contents
          if (beyond !== "EMPTY" && beyond !== "WALL") continue
          value = beyond === "WALL" ? 4 : 2
        } else if (cell.contents !== "EMPTY") continue
        if (rear.some(([dx,dy]) => dx === x && dy === y)) value += 3
        if (value > score) { score = value; move = direction }
      }
      return {action:move ? {type:"MOVE",direction:move} : {type:"TURN",direction:input.self.facing},soldierMemory:{}}
    }`

// The only treatment is the sign of the nearest visible enemy distance.
// Both policies select the same way, avoid immediate reversals, prefer
// open ground to occupied cells on ties and never choose TURN_TO_STONE.
export const probeSource = (
  key: (typeof probes)[number] | (typeof contactProbes)[number],
) => `
const preference = ${key.startsWith("separate") ? 1 : -1}
const moves = [["UP",0,-1,"DOWN"],["RIGHT",1,0,"LEFT"],["DOWN",0,1,"UP"],["LEFT",-1,0,"RIGHT"]]
export default {
  selectActivations(input) {
    return { activationOrders: input.mySoldiers.filter(s => s.status === "ACTIVE")
      .slice(0, input.activationCount).map(s => ({soldierId:s.id})), strategyMemory:{} }
  },
  soldierBrain(input) {
    const cells = input.awarenessGrid.cells
    const enemies = cells.filter(c => c.contents === "ENEMY_ACTIVE")${key.endsWith("-contact") ? contactResponse : ""}
    let best = -1000
    let choice = null
    for (const [direction,x,y,reverse] of moves) {
      if (input.self.lastSuccessfulMoveDirection === reverse) continue
      const cell = cells.find(c => c.dx === x && c.dy === y)
      if (cell.contents !== "EMPTY" && cell.contents !== "ENEMY_ACTIVE") continue
      const distance = enemies.reduce((d,c) => Math.min(d,Math.abs(c.dx-x)+Math.abs(c.dy-y)),6)
      const score = preference * 8 * distance + (cell.contents === "EMPTY" ? 2 : 0) + (input.self.facing === direction ? 1 : 0)
      if (score > best) { best = score; choice = direction }
    }
    return {action:choice ? {type:"MOVE",direction:choice} : {type:"TURN",direction:input.self.facing},soldierMemory:{}}
  }
}`
