import type {
  CanonicalCompatibilityTupleLifecycle,
  Direction,
  FullBoardSnapshot,
  Position,
  SoldierSnapshot,
  SoldierStatus,
} from "@cowards/spec"
import { classifyCanonicalCompatibilityTupleId } from "@cowards/spec"
import type { ReplayReadyDto, ReplayTimelineEntryDto } from "../../types.js"

const V1_37_CURRENT_REPLAY_BOARD_EVENT_TYPES = new Set<string>([
  "MATCH_STARTED",
  "ROUND_STARTED",
  "STRATEGY_EVALUATED",
  "ACTIVATION_STARTED",
  "ACTIVATION_SKIPPED",
  "ACTIVATION_ENDED",
  "CYCLE_STARTED",
  "CYCLE_ENDED",
  "AWARENESS_GRID_OBSERVED",
  "ACTION_EMITTED",
  "MOVE_ADVANCED",
  "MOVE_BLOCKED",
  "TURN_RESOLVED",
  "PUSH_RESOLVED",
  "PUSH_BLOCKED",
  "BACKSTAB_RESOLVED",
  "SOLDIER_STONED",
  "SOLDIER_FELL",
  "CONTRACTION_RESOLVED",
  "MATCH_ENDED",
  "RUNTIME_VIOLATION",
])

export const resolveReplayBoardEventContract = (
  semanticTupleId: string,
  eventType: string,
): CanonicalCompatibilityTupleLifecycle =>
  V1_37_CURRENT_REPLAY_BOARD_EVENT_TYPES.has(eventType)
    ? classifyCanonicalCompatibilityTupleId(semanticTupleId)
    : "historical-or-unknown"

export const ReplayBoardColors = {
  ownerBottom: "#256d85",
  ownerTop: "#b65a3a",
  stone: "#7d8580",
  terrain: "#46514c",
  warning: "#9a6b12",
  destructive: "#b42318",
  backstab: "#d1403f",
  push: "#b8872c",
  fall: "#6e5acb",
  boardLine: "#c9d1c5",
  selected: "#17201a",
} as const

export type BoardSoldierShape = "active-circle" | "stone-diamond" | "fallen-x"
export type BoardSoldierTexture = "solid" | "cracked" | "absent"
export type BoardEventCalloutVariant =
  | "backstab"
  | "push"
  | "fall"
  | "stone"
  | "blocked"
  | "contraction"
  | "runtime-violation"
  | "outcome"

export interface BoardSoldierDescriptor {
  id: string
  shortLabel: string
  owner: string
  badgeNumber: number
  status: SoldierStatus
  position: Position | null
  previousPosition: Position | null
  previousStatus: SoldierStatus
  facing: Direction | null
  previousFacing: Direction | null
  selected: boolean
  fill: string
  ownerFill: string
  shape: BoardSoldierShape
  texture: BoardSoldierTexture
  transition:
    | "steady"
    | "move"
    | "pushed"
    | "stone"
    | "fall"
    | "backstab"
    | "turn"
  motion: "steady" | "move" | "pushed" | "stone" | "fall" | "backstab" | "turn"
}

export interface BoardTerrainDescriptor {
  id: string
  position: Position
  fill: string
  shape: "terrain-square"
  texture: "hatched"
}

export interface BoardBoundsDescriptor {
  minX: number
  maxX: number
  minY: number
  maxY: number
  previousMinX: number
  previousMaxX: number
  previousMinY: number
  previousMaxY: number
  stroke: string
  contractionActive: boolean
  contractionStroke: string
}

export interface BoardEventCalloutDescriptor {
  variant: BoardEventCalloutVariant
  label: string
  color: string
  sequence: number
  from?: Position | undefined
  to?: Position | undefined
}

export interface ReplayBoardModel {
  sequence: number
  arenaBounds: BoardBoundsDescriptor
  board: FullBoardSnapshot
  bounds: BoardBoundsDescriptor
  soldiers: BoardSoldierDescriptor[]
  terrain: BoardTerrainDescriptor[]
  callout: BoardEventCalloutDescriptor | null
}

// Work in screen pixels. The nearest clear rectangle is either centered on
// the event or aligned with an edge of the board or an occupied square.
export function placeReplayCallout(
  anchor: Position,
  label: { width: number; height: number },
  board: {
    originX: number
    originY: number
    boardWidth: number
    boardHeight: number
    cellSize: number
  },
  occupied: Position[],
): Position | null {
  const margin = 3
  const left = board.originX + label.width / 2 + margin
  const right = board.originX + board.boardWidth - label.width / 2 - margin
  const top = board.originY + label.height / 2 + margin
  const bottom = board.originY + board.boardHeight - label.height / 2 - margin
  if (left > right || top > bottom) return null

  const dx = (label.width + board.cellSize) / 2 + margin
  const dy = (label.height + board.cellSize) / 2 + margin
  const xs = new Set([Math.min(right, Math.max(left, anchor.x))])
  const ys = new Set([Math.min(bottom, Math.max(top, anchor.y))])
  for (const { x, y } of occupied) {
    xs.add(x - dx).add(x + dx)
    ys.add(y - dy).add(y + dy)
  }

  let best: Position | null = null
  let nearest = Infinity
  for (const x of xs) {
    if (x < left || x > right) continue
    for (const y of ys) {
      if (y < top || y > bottom) continue
      const distance = (x - anchor.x) ** 2 + (y - anchor.y) ** 2
      if (distance >= nearest) continue
      if (
        occupied.some(
          (p) => x > p.x - dx && x < p.x + dx && y > p.y - dy && y < p.y + dy,
        )
      )
        continue
      best = { x, y }
      nearest = distance
    }
  }
  return best
}

const stateIndexAtSequence = (data: ReplayReadyDto, sequence: number): number =>
  Math.max(
    data.states.findIndex((state) => state.sequence === sequence),
    0,
  )

const stateAtSequence = (data: ReplayReadyDto, sequence: number) =>
  data.states[stateIndexAtSequence(data, sequence)] ?? data.states[0]!

const previousStateAtSequence = (data: ReplayReadyDto, sequence: number) => {
  const index = stateIndexAtSequence(data, sequence)
  return data.states[Math.max(index - 1, 0)] ?? data.states[0]!
}

const entryAtSequence = (data: ReplayReadyDto, sequence: number) =>
  data.timeline.find((entry) => entry.sequence === sequence) ??
  data.timeline[0]!

const ownerColor = (data: ReplayReadyDto, ownerPlayerId: string): string =>
  ownerPlayerId === data.metadata.bottomPlayerId
    ? ReplayBoardColors.ownerBottom
    : ReplayBoardColors.ownerTop

const soldierShape = (status: SoldierStatus): BoardSoldierShape => {
  if (status === "STONE") {
    return "stone-diamond"
  }
  if (status === "FALLEN") {
    return "fallen-x"
  }
  return "active-circle"
}

const soldierTexture = (status: SoldierStatus): BoardSoldierTexture => {
  if (status === "STONE") {
    return "cracked"
  }
  if (status === "FALLEN") {
    return "absent"
  }
  return "solid"
}

const buildBadgeNumbers = (
  soldiers: SoldierSnapshot[],
): Map<string, number> => {
  const ownerCounts = new Map<string, number>()
  const badges = new Map<string, number>()

  for (const soldier of soldiers) {
    const next = (ownerCounts.get(soldier.ownerPlayerId) ?? 0) + 1
    ownerCounts.set(soldier.ownerPlayerId, next)
    badges.set(soldier.id, next)
  }

  return badges
}

const isContractionEvent = (entry: ReplayTimelineEntryDto): boolean =>
  entry.type === "CONTRACTION_RESOLVED"

const samePosition = (left: Position | null, right: Position | null): boolean =>
  left === right ||
  (left !== null && right !== null && left.x === right.x && left.y === right.y)

const getPayloadRecord = (
  entry: ReplayTimelineEntryDto,
): Record<string, unknown> =>
  entry.payload !== null &&
  typeof entry.payload === "object" &&
  !Array.isArray(entry.payload)
    ? entry.payload
    : {}

const eventReason = (entry: ReplayTimelineEntryDto): string | undefined => {
  const reason = getPayloadRecord(entry).reason
  return typeof reason === "string" ? reason : undefined
}

const getPositionField = (
  entry: ReplayTimelineEntryDto,
  keys: string[],
): Position | undefined => {
  const payload = getPayloadRecord(entry)
  for (const key of keys) {
    const value = payload[key]
    if (
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      typeof (value as { x?: unknown }).x === "number" &&
      typeof (value as { y?: unknown }).y === "number"
    ) {
      return { x: (value as { x: number }).x, y: (value as { y: number }).y }
    }
  }
  return undefined
}

const findSoldier = (
  board: FullBoardSnapshot,
  soldierId: unknown,
): SoldierSnapshot | undefined =>
  typeof soldierId === "string"
    ? board.soldiers.find((soldier) => soldier.id === soldierId)
    : undefined

const optionalPosition = (
  position: Position | null | undefined,
): Position | undefined => position ?? undefined

const backstabPair = (
  entry: ReplayTimelineEntryDto,
  preferredVictimId?: string,
): { attackerId: string; victimId: string } | null => {
  const payload = getPayloadRecord(entry)
  const pairs = payload.pairs
  if (!Array.isArray(pairs)) {
    return null
  }
  const pair = preferredVictimId
    ? (pairs.find((item) => item?.victimId === preferredVictimId) ?? pairs[0])
    : pairs[0]
  if (
    pair !== null &&
    typeof pair === "object" &&
    !Array.isArray(pair) &&
    typeof (pair as { attackerId?: unknown }).attackerId === "string" &&
    typeof (pair as { victimId?: unknown }).victimId === "string"
  ) {
    return {
      attackerId: (pair as { attackerId: string }).attackerId,
      victimId: (pair as { victimId: string }).victimId,
    }
  }
  return null
}

const inferCalloutPositions = (
  entry: ReplayTimelineEntryDto,
  previousBoard?: FullBoardSnapshot,
  currentBoard?: FullBoardSnapshot,
  preferredVictimId?: string,
): { from?: Position | undefined; to?: Position | undefined } => {
  const explicit = {
    from: getPositionField(entry, ["from", "fromPosition", "start"]),
    to: getPositionField(entry, ["to", "toPosition", "end", "position"]),
  }
  if (explicit.from || explicit.to || !previousBoard || !currentBoard) {
    return explicit
  }

  const payload = getPayloadRecord(entry)
  const contextSoldier = findSoldier(previousBoard, entry.context.soldierId)
  const payloadSoldier = findSoldier(previousBoard, payload.soldierId)
  const currentPayloadSoldier = findSoldier(currentBoard, payload.soldierId)
  const targetSoldier = findSoldier(previousBoard, payload.targetSoldierId)
  const currentTargetSoldier = findSoldier(
    currentBoard,
    payload.targetSoldierId,
  )

  switch (entry.type) {
    case "MOVE_ADVANCED":
      return {
        from: optionalPosition(
          payloadSoldier?.position ?? contextSoldier?.position,
        ),
        to: optionalPosition(currentPayloadSoldier?.position),
      }
    case "PUSH_RESOLVED":
    case "PUSH_ATTEMPTED":
    case "PUSH_BLOCKED":
      return {
        from: optionalPosition(
          targetSoldier?.position ?? payloadSoldier?.position,
        ),
        to: optionalPosition(
          currentTargetSoldier?.position ?? targetSoldier?.position,
        ),
      }
    case "SOLDIER_FELL":
      return {
        from: optionalPosition(
          payloadSoldier?.position ?? contextSoldier?.position,
        ),
        to: optionalPosition(
          payloadSoldier?.position ?? contextSoldier?.position,
        ),
      }
    case "SOLDIER_STONED":
      return {
        from: optionalPosition(
          currentPayloadSoldier?.position ??
            payloadSoldier?.position ??
            contextSoldier?.position,
        ),
        to: optionalPosition(
          currentPayloadSoldier?.position ??
            payloadSoldier?.position ??
            contextSoldier?.position,
        ),
      }
    case "BACKSTAB_RESOLVED": {
      const pair = backstabPair(entry, preferredVictimId)
      const attacker = findSoldier(previousBoard, pair?.attackerId)
      const victim = findSoldier(previousBoard, pair?.victimId)
      return {
        from: optionalPosition(attacker?.position),
        to: optionalPosition(victim?.position),
      }
    }
    case "RUNTIME_VIOLATION":
    case "MOVE_BLOCKED":
      return {
        from: optionalPosition(
          payloadSoldier?.position ?? contextSoldier?.position,
        ),
        to: optionalPosition(
          payloadSoldier?.position ?? contextSoldier?.position,
        ),
      }
    default:
      return {}
  }
}

export const getEventCalloutDescriptor = (
  entry: ReplayTimelineEntryDto,
  previousBoard?: FullBoardSnapshot,
  currentBoard?: FullBoardSnapshot,
  preferredVictimId?: string,
): BoardEventCalloutDescriptor | null => {
  const positions = inferCalloutPositions(
    entry,
    previousBoard,
    currentBoard,
    preferredVictimId,
  )
  const base = {
    sequence: entry.sequence,
    ...positions,
  }

  switch (entry.type) {
    case "BACKSTAB_RESOLVED":
      return {
        ...base,
        variant: "backstab",
        label: "Backstab",
        color: ReplayBoardColors.backstab,
      }
    case "PUSH_ATTEMPTED":
    case "PUSH_RESOLVED":
      return {
        ...base,
        variant: "push",
        label: "Push",
        color: ReplayBoardColors.push,
      }
    case "SOLDIER_FELL":
      return {
        ...base,
        variant: "fall",
        label: eventReason(entry) === "NO_ADVANCE" ? "No Advance" : "Fall",
        color: ReplayBoardColors.fall,
      }
    case "SOLDIER_STONED":
      return {
        ...base,
        variant: "stone",
        label:
          eventReason(entry) === "NO_ADVANCE"
            ? "No Advance"
            : eventReason(entry) === "TURN_TO_STONE"
              ? "Chose STONE"
              : "Stone",
        color: ReplayBoardColors.stone,
      }
    case "MOVE_BLOCKED":
    case "PUSH_BLOCKED":
      return {
        ...base,
        variant: "blocked",
        label:
          entry.type === "MOVE_BLOCKED" &&
          eventReason(entry) === "IMMEDIATE_REVERSAL"
            ? "No reverse"
            : "Blocked",
        color: ReplayBoardColors.warning,
      }
    case "CONTRACTION_RESOLVED":
      return {
        ...base,
        variant: "contraction",
        label: "Contraction",
        color: ReplayBoardColors.terrain,
      }
    case "RUNTIME_VIOLATION":
      return {
        ...base,
        variant: "runtime-violation",
        label: "Runtime violation",
        color: ReplayBoardColors.destructive,
      }
    case "MATCH_ENDED":
      return {
        ...base,
        variant: "outcome",
        label: "Outcome",
        color: ReplayBoardColors.selected,
      }
    default:
      return null
  }
}

const transitionFor = (
  soldier: SoldierSnapshot,
  previousSoldier: SoldierSnapshot | undefined,
  entry: ReplayTimelineEntryDto,
): BoardSoldierDescriptor["transition"] => {
  if (!previousSoldier) {
    return "steady"
  }
  if (previousSoldier.status !== "FALLEN" && soldier.status === "FALLEN") {
    return "fall"
  }
  if (previousSoldier.status !== "STONE" && soldier.status === "STONE") {
    return entry.type === "BACKSTAB_RESOLVED" ? "backstab" : "stone"
  }
  if (!samePosition(previousSoldier.position, soldier.position)) {
    return entry.type === "PUSH_RESOLVED" ? "pushed" : "move"
  }
  if (previousSoldier.facing !== soldier.facing) {
    return "turn"
  }
  return "steady"
}

const createBoundsDescriptor = (
  current: FullBoardSnapshot["bounds"],
  previous: FullBoardSnapshot["bounds"],
  entry: ReplayTimelineEntryDto,
): BoardBoundsDescriptor => ({
  ...current,
  previousMinX: previous.minX,
  previousMaxX: previous.maxX,
  previousMinY: previous.minY,
  previousMaxY: previous.maxY,
  stroke: ReplayBoardColors.boardLine,
  contractionActive: isContractionEvent(entry),
  contractionStroke: ReplayBoardColors.terrain,
})

export const buildReplayBoardModel = (
  data: ReplayReadyDto,
  selectedSequence: number,
  selectedSoldierId: string | null,
  preferredVictimId?: string,
): ReplayBoardModel => {
  const state = stateAtSequence(data, selectedSequence)
  const previousState = previousStateAtSequence(data, selectedSequence)
  const entry = entryAtSequence(data, state.sequence)
  const badges = buildBadgeNumbers(state.board.soldiers)
  const previousSoldiers = new Map(
    previousState.board.soldiers.map((soldier) => [soldier.id, soldier]),
  )

  return {
    sequence: state.sequence,
    arenaBounds: createBoundsDescriptor(
      data.states[0]?.board.bounds ?? state.board.bounds,
      data.states[0]?.board.bounds ?? state.board.bounds,
      entry,
    ),
    board: state.board,
    bounds: createBoundsDescriptor(
      state.board.bounds,
      previousState.board.bounds,
      entry,
    ),
    soldiers: state.board.soldiers.map((soldier) => {
      const badgeNumber = badges.get(soldier.id) ?? 0
      const previousSoldier = previousSoldiers.get(soldier.id)
      const ownerFill = ownerColor(data, soldier.ownerPlayerId)
      const transition = transitionFor(soldier, previousSoldier, entry)
      return {
        id: soldier.id,
        shortLabel: `${badgeNumber}`,
        owner: soldier.ownerPlayerId,
        badgeNumber,
        status: soldier.status,
        position: soldier.position,
        previousPosition: previousSoldier?.position ?? soldier.position,
        previousStatus: previousSoldier?.status ?? soldier.status,
        facing: soldier.facing,
        previousFacing: previousSoldier?.facing ?? soldier.facing,
        selected: soldier.id === selectedSoldierId,
        fill: soldier.status === "STONE" ? ReplayBoardColors.stone : ownerFill,
        ownerFill,
        shape: soldierShape(soldier.status),
        texture: soldierTexture(soldier.status),
        transition: transition === "turn" ? "steady" : transition,
        motion: transition,
      }
    }),
    terrain: state.board.terrainStones.map((position) => ({
      id: `terrain:${position.x}:${position.y}`,
      position,
      fill: ReplayBoardColors.terrain,
      shape: "terrain-square",
      texture: "hatched",
    })),
    callout: getEventCalloutDescriptor(
      entry,
      previousState.board,
      state.board,
      preferredVictimId,
    ),
  }
}

// Describe only the recorded result. In particular, read the victim's facing
// from the last position before the scan.
const replayMoments = [
  { type: "MOVE_ADVANCED", label: "Successful MOVE" },
  { type: "PUSH_RESOLVED", label: "Push" },
  { type: "BACKSTAB_RESOLVED", label: "Backstab" },
] as const

export function firstReplayMoments(data: ReplayReadyDto) {
  return replayMoments.map(({ type, label }) => ({
    label,
    index: data.timeline.findIndex((event) => event.type === type),
  }))
}

export function replayMomentSoldier(entry: ReplayTimelineEntryDto) {
  if (entry.type === "BACKSTAB_RESOLVED")
    return backstabPair(entry)?.victimId ?? null
  const payload = getPayloadRecord(entry)
  const id =
    entry.type === "PUSH_RESOLVED" ? payload.targetSoldierId : payload.soldierId
  return typeof id === "string" ? id : null
}

const facingLabel = {
  UP: "up ↑",
  RIGHT: "right →",
  DOWN: "down ↓",
  LEFT: "left ←",
}

const movementRequirement =
  "A Soldier must Advance during its own Activation to avoid removal at Round end."

export function describeReplayMoment(
  data: ReplayReadyDto,
  entry: ReplayTimelineEntryDto,
  before = false,
): string {
  const payload = getPayloadRecord(entry)
  const previous = previousStateAtSequence(data, entry.sequence).board
  const side = (unit: SoldierSnapshot) =>
    unit.ownerPlayerId === data.metadata.bottomPlayerId ? "Blue" : "Orange"
  const actor = findSoldier(previous, payload.soldierId)
  switch (entry.type) {
    case "MOVE_ADVANCED": {
      if (before)
        return "Watch the circled Soldier. An Advance changes its square and can change its facing."
      if (payload.advanceCredit === false)
        return "The Soldier returned to its previous departure square. The MOVE succeeded without earning Advance credit. Earlier credit still counts."
      const moved = findSoldier(
        stateAtSequence(data, entry.sequence).board,
        payload.soldierId,
      )
      return moved?.facing
        ? `${side(moved)} advanced one square and now faces ${facingLabel[moved.facing]}. ${movementRequirement}`
        : `An Advance moves the Soldier into a new square. ${movementRequirement}`
    }
    case "PUSH_RESOLVED": {
      const target = findSoldier(previous, payload.targetSoldierId)
      if (before)
        return "The circled Soldier is the target. Which way is it facing? The mover approaches from the side."
      const explanation = `The mover takes the vacated square. A return earns no credit. Being pushed clears move history and earns no credit. ${movementRequirement}`
      if (!actor || !target?.facing) return explanation
      const result =
        payload.pushedOffBoard === true ? "off the board" : "one square"
      return `${side(target)} faced ${facingLabel[target.facing]}. ${side(actor)} pushed it ${result} from the side. ${explanation}`
    }
    case "BACKSTAB_RESOLVED": {
      const pair = backstabPair(entry)
      const victim = findSoldier(previous, pair?.victimId)
      const attacker = findSoldier(previous, pair?.attackerId)
      if (!victim?.facing || !attacker)
        return "Backstab checks the square directly behind the victim. The attacker can face any direction."
      const facing = facingLabel[victim.facing]
      if (before)
        return `The circled Soldier faces ${facing}. Who stands directly behind it? The attacker can face any direction.`
      const when =
        payload.boundary === "cycle-start"
          ? "at Cycle start"
          : payload.boundary === "cycle-end"
            ? "at Cycle end"
            : "during the scan"
      return `${side(victim)} faced ${facing}. ${side(attacker)} stood directly behind it ${when}, so the ${side(victim)} Soldier became STONE.`
    }
    case "MOVE_BLOCKED":
    case "PUSH_BLOCKED":
      return "Blocked. This Action used a Cycle without an Advance."
    case "TURN_RESOLVED":
      return "A turn changes facing without an Advance. Check the square behind the Soldier now."
    case "RUNTIME_VIOLATION":
      return before
        ? "Inspect the position before the violation."
        : "A Strategy violated a runtime limit or contract. Check the public event for the reported category."
    case "CONTRACTION_RESOLVED":
      return before
        ? "Check the outer ring."
        : "The board shrank. Soldiers outside the new bounds fell."
    case "SOLDIER_FELL":
      if (payload.reason === "NO_ADVANCE")
        return before
          ? "Which selected Soldiers still need an Advance?"
          : "At Round end all selected ACTIVE Soldiers without Advance credit became FALLEN together. Their squares are empty."
      return before
        ? "Check this Soldier’s position at the edge."
        : payload.reason === "BOARD_CONTRACTION"
          ? "Contraction removed its square."
          : payload.reason === "PUSHED_OFF_BOARD"
            ? "A Push sent it off the board."
            : "The Soldier left the board."
    case "SOLDIER_STONED":
      if (payload.reason === "NO_ADVANCE")
        return "This Soldier ended its Activation without an Advance and became STONE."
      if (payload.reason === "TURN_TO_STONE")
        return "The Strategy chose to turn this Soldier to STONE."
  }
  return "Both teams start facing the center. A diamond marks STONE."
}
