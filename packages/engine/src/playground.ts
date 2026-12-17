import {
  CANONICAL_ARENA_CATALOG_V1_37,
  halfTurn,
  localRevisionModifiers,
  INITIAL_BOUNDS,
  JsonValueSchema,
  StructuredObjectiveV1Schema,
  parseAuthorResult,
  CoveredAuthorBrainSchema,
  AuthorBrainSchema,
  CoveredSoldierBrainInputV1Schema,
  SoldierBrainInputV119Schema,
  AuthorCommanderSchema,
  StrategyInputV119Schema,
  type PlaygroundPosition,
  type PlaygroundProgram,
  type JsonValue,
  type SoldierBrainInputV119,
  type StrategyInputV119,
} from "@cowards/spec"
import { MATCH_KERNEL } from "./kernel/driver.js"
import {
  createStrategyInput,
  createSoldierBrainInput,
} from "./runtime-inputs.js"
import { getActivationCountForRound } from "./activation.js"
import { isWithinBounds, positionKey } from "./selectors.js"

function requireSetup(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new Error(reason)
}
function value(raw: unknown): JsonValue {
  if (raw === undefined) return null
  const parsed = JsonValueSchema.safeParse(raw)
  requireSetup(
    parsed.success && JSON.stringify(parsed.data) === JSON.stringify(raw),
    "Use plain JSON for memory and objectives.",
  )
  return parsed.data
}

// Build only an observation. No kernel transition, opponent invocation or Chronicle.
export function playgroundInput(
  p: PlaygroundPosition,
  program: PlaygroundProgram,
) {
  const { callbacks, coordinateMode, orderContract, visibility } = program
  const prefix =
    "practice:" +
    localRevisionModifiers(orderContract, visibility, coordinateMode, callbacks)
  const player =
      (p.method === "soldierBrain" && p.selfOwner) || "player:workshop-local",
    opponent = "player:opponent:reckless"
  const first = p.initialInitiative === "first" ? player : opponent
  const { state } = MATCH_KERNEL.createMachineV119({
    matchId: "match:practice:opening",
    seed: "seed:smoke:001:practice",
    arenaVariant: CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
      (a) => a.id === "arena:smoke:v1",
    )!,
    bottomPlayerId: p.side === "bottom" ? player : opponent,
    topPlayerId: p.side === "top" ? player : opponent,
    bottomStrategyRevisionId: prefix + "blue",
    topStrategyRevisionId: prefix + "orange",
    initialInitiativePlayerId: first,
  })
  const { minX, maxX, minY, maxY } = p.bounds
  requireSetup(
    minX >= 0 &&
      minY >= 0 &&
      maxX <= 11 &&
      maxY <= 11 &&
      minX <= maxX &&
      minY <= maxY,
    "Choose ordered bounds within 0–11.",
  )
  state.bounds = p.bounds
  state.phaseNumber = p.phaseNumber
  state.roundNumber = p.roundNumber
  state.activationCount = getActivationCountForRound(p.roundNumber)
  state.initiativePlayerId =
    p.roundNumber % 2 ? first : first === player ? opponent : player
  state.terrainStones = p.terrainStones
  if (p.soldiers) {
    const roster = new Map(
      p.soldiers.map((s) => [s.side + "-soldier-" + s.number, s]),
    )
    requireSetup(roster.size === p.soldiers.length, "List each Soldier once.")
    for (const soldier of state.soldiers) {
      const piece = roster.get(soldier.id)
      if (piece) {
        requireSetup(
          piece.status === "FALLEN"
            ? piece.position === null
            : piece.position !== null && piece.facing !== null,
          "Give ACTIVE and STONE Soldiers a position and facing. Use a null position when FALLEN.",
        )
        soldier.status = piece.status
        soldier.facing = piece.facing
        soldier.position = piece.position
        soldier.lastSuccessfulMoveDirection = piece.lastSuccessfulMoveDirection
      } else
        Object.assign(soldier, {
          status: "FALLEN",
          position: null,
          facing: null,
        })
    }
  }
  const occupied = new Set<string>()
  for (const point of [
    ...state.terrainStones,
    ...state.soldiers.map((s) => s.position),
  ]) {
    if (!point) continue
    requireSetup(
      isWithinBounds(point, p.bounds) && !occupied.has(positionKey(point)),
      "Place Soldiers and terrain on distinct squares inside the bounds.",
    )
    occupied.add(positionKey(point))
  }
  const turn =
    p.side === "top" && coordinateMode === "relative-v1"
      ? halfTurn(INITIAL_BOUNDS)
      : null
  const author = callbacks === "author-v1"
  const abi = "strategy-runtime-abi-v1.19"
  if (p.method === "selectActivations") {
    state.players.find((a) => a.id === player)!.strategyMemory = value(
      p.strategyMemory,
    )
    const raw = createStrategyInput(
      state,
      player,
      abi,
      true,
    ) as StrategyInputV119
    const input = turn ? turn.commander(raw) : raw
    ;(author ? AuthorCommanderSchema : StrategyInputV119Schema).parse(input)
    return { method: p.method, input, synthetic: false }
  }
  const self = state.soldiers.find(
    (s) => s.id === p.side + "-soldier-" + p.soldier,
  )!
  requireSetup(
    self.status === "ACTIVE",
    "Select an ACTIVE Soldier on your side.",
  )
  self.soldierMemory = value(p.soldierMemory)
  const activationMemory = value(p.activationMemory)
  requireSetup(
    author || (p.activationMemory === undefined && p.lastAction === undefined),
    "Activation memory and feedback require Author v1.",
  )
  requireSetup(
    parseAuthorResult(
      { action: { type: "WAIT" }, soldierMemory: self.soldierMemory },
      activationMemory,
    ).success,
    "Soldier and Activation memory share 2 KiB.",
  )
  const lastAction = p.lastAction ?? null
  // The author supplies the delivered objective, feedback and cell offsets
  // in callback coordinates. Keep opaque JSON intact through the half-turn.
  let objective = p.objective === undefined ? undefined : value(p.objective)
  if (objective !== undefined && orderContract === "structured-v1") {
    const o = StructuredObjectiveV1Schema.parse(objective)
    requireSetup(
      isWithinBounds(
        { x: o.targetX, y: o.targetY },
        turn ? turn.bounds(p.bounds) : p.bounds,
      ),
      "Objective target outside callback bounds.",
    )
    objective = o
  }
  const raw = createSoldierBrainInput(
    state,
    self.id,
    p.cycleIndex,
    objective,
    p.hasAdvancedThisActivation,
    abi,
    visibility,
    true,
    {
      activationMemory,
      lastAction: turn ? turn.feedback(lastAction) : lastAction,
    },
  ) as SoldierBrainInputV119
  const input = turn ? turn.brain(raw) : raw
  const edited = new Set<number>()
  for (const { index, contents, facing } of p.syntheticCells ?? []) {
    requireSetup(!edited.has(index), "Edit each synthetic cell only once.")
    edited.add(index)
    requireSetup(
      /^(FRIENDLY|ENEMY)_/.test(contents) === (facing !== undefined),
      "Supply facing only for Soldier cells.",
    )
    const { dx, dy, absoluteX, absoluteY } = input.awarenessGrid.cells[index]!
    input.awarenessGrid.cells[index] = {
      dx,
      dy,
      absoluteX,
      absoluteY,
      contents,
      ...(facing ? { facing } : {}),
    }
  }
  const clear = visibility === "clear-v1"
  ;(author
    ? clear
      ? AuthorBrainSchema
      : CoveredAuthorBrainSchema
    : clear
      ? SoldierBrainInputV119Schema
      : CoveredSoldierBrainInputV1Schema
  ).parse(input)
  return { method: p.method, input, synthetic: edited.size > 0 }
}
