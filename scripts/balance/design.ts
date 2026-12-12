import {
  ARENA_CATALOG_VERSION_V1_37,
  CANONICAL_ARENA_CATALOG_V1_37,
  createSetScenarioV137,
} from "@cowards/spec"

export const defenders = ["center-turtle", "escape-artist"] as const
export const pursuers = ["aggro-chaser", "backstab-hunter"] as const
export const probes = ["separate", "approach"] as const
const starters = [...defenders, ...pursuers]
type Starter = (typeof starters)[number]
export type Policy = Starter | (typeof probes)[number]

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
export const schedule = pairs.flatMap(({ a, b }) =>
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
export type Trial = (typeof schedule)[number]

// The only treatment is the sign of the nearest visible enemy distance.
// Both policies select the same way, avoid immediate reversals, prefer
// open ground to occupied cells on ties and never choose TURN_TO_STONE.
export const probeSource = (key: (typeof probes)[number]) => `
const preference = ${key === "separate" ? 1 : -1}
const moves = [["UP",0,-1,"DOWN"],["RIGHT",1,0,"LEFT"],["DOWN",0,1,"UP"],["LEFT",-1,0,"RIGHT"]]
export default {
  selectActivations(input) {
    return { activationOrders: input.mySoldiers.filter(s => s.status === "ACTIVE")
      .slice(0, input.activationCount).map(s => ({soldierId:s.id})), strategyMemory:{} }
  },
  soldierBrain(input) {
    const cells = input.awarenessGrid.cells
    const enemies = cells.filter(c => c.contents === "ENEMY_ACTIVE")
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
