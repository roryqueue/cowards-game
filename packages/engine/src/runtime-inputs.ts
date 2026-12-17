import {
  revisionCallbacks,
  CURRENT_SEMANTIC_RUNTIME_ABI_VERSION,
  MAX_ACTIVATION_CYCLES,
  SoldierBrainInputSchema,
  StrategyInputSchema,
  resolveSoldierBrainInputSchema,
  resolveStrategyInputSchema,
  CoveredSoldierBrainInputV1Schema,
  type LocalVisibility,
  type AwarenessCell,
  type AwarenessCellContents,
  type AwarenessGrid5x5,
  type Direction,
  type JsonValue,
  type Soldier,
  type SoldierBrainInput,
  type SoldierBrainInputV119,
  type StrategyInput,
  type StrategyInputV119,
} from "@cowards/spec"
import {
  getFullBoardSnapshot,
  getOccupyingSoldier,
  getOpponentPlayer,
  getPlayer,
  getSoldier,
  getSoldierSnapshot,
  getTerrainStoneAt,
  isWithinBounds,
} from "./selectors.js"
import { getRoundPlayerOrder } from "./activation.js"
import type { ActivationSlotState, GameState } from "./types.js"

const awarenessContents = (
  state: GameState,
  self: Soldier,
  absoluteX: number,
  absoluteY: number,
): { contents: AwarenessCellContents; facing?: Direction | undefined } => {
  const position = { x: absoluteX, y: absoluteY }
  if (!isWithinBounds(position, state.bounds)) {
    return { contents: "WALL" }
  }
  if (getTerrainStoneAt(state, position)) {
    return { contents: "TERRAIN_STONE" }
  }
  const occupying = getOccupyingSoldier(state, position)
  if (!occupying) {
    return { contents: "EMPTY" }
  }
  const friendly = occupying.ownerPlayerId === self.ownerPlayerId
  const kind = occupying.status === "STONE" ? "STONE" : "ACTIVE"
  return {
    contents:
      `${friendly ? "FRIENDLY" : "ENEMY"}_${kind}` as AwarenessCellContents,
    ...(occupying.facing ? { facing: occupying.facing } : {}),
  }
}

export const createAwarenessGrid = (
  state: GameState,
  soldier: Soldier,
  visibility: LocalVisibility = "clear-v1",
): AwarenessGrid5x5 => {
  if (soldier.position === null) {
    return { cells: [] }
  }

  const cells: AwarenessCell[] = []
  for (const dy of [-2, -1, 0, 1, 2] as const) {
    for (const dx of [-2, -1, 0, 1, 2] as const) {
      const absoluteX = soldier.position.x + dx
      const absoluteY = soldier.position.y + dy
      cells.push({
        dx,
        dy,
        absoluteX,
        absoluteY,
        ...awarenessContents(state, soldier, absoluteX, absoluteY),
      })
    }
  }
  if (visibility === "clear-v1") return { cells }
  // Every outer offset has a single possible adjacent blocker. Halving
  // toward zero maps each three-cell fan to its cardinal and each corner
  // to its diagonal. Read blockers only from the original inner ring.
  return {
    cells: cells.map((cell) => {
      const { dx, dy, absoluteX, absoluteY, contents } = cell
      if (contents === "WALL" || Math.max(Math.abs(dx), Math.abs(dy)) !== 2)
        return cell
      const blocker =
        cells[12 + Math.trunc(dy / 2) * 5 + Math.trunc(dx / 2)]!.contents
      if (
        blocker.endsWith("_STONE") ||
        (visibility === "full-cover-v1" && blocker.endsWith("_ACTIVE"))
      )
        return { dx, dy, absoluteX, absoluteY, contents: "UNKNOWN" }
      return cell
    }),
  }
}

export function selectionFacts(input: StrategyInputV119) {
  const active = (team: StrategyInputV119["mySoldiers"]) =>
    team.filter((s) => s.status === "ACTIVE").length
  const activeSoldiers = active(input.mySoldiers),
    activeEnemies = active(input.enemySoldiers)
  const requiredActivations = Math.min(activeSoldiers, input.activationCount)
  const order = getRoundPlayerOrder(
    input.hasRoundInitiative ? "you" : "enemy",
    input.hasRoundInitiative ? "enemy" : "you",
    input.activationCount,
  )
  const activationSchedule = order.flatMap((team, i) => {
    const slot = Math.floor(i / 2) + 1
    return slot <= (team === "you" ? activeSoldiers : activeEnemies)
      ? [{ team, slot }]
      : []
  })
  return {
    activeSoldiers,
    activeEnemies,
    requiredActivations,
    activationSchedule,
  }
}
export function soldierClock(state: GameState, index: number) {
  return {
    phaseNumber: state.phaseNumber,
    roundNumber: state.roundNumber,
    boardBounds: { ...state.bounds },
    cyclesRemaining: MAX_ACTIVATION_CYCLES - index,
    contractsAfterRound: state.roundNumber === 4,
  }
}
export const usesAuthorInputs = (state: GameState, id: string) =>
  revisionCallbacks(getPlayer(state, id)!.strategyRevisionId) === "author-v1"

export const createStrategyInput = (
  state: GameState,
  playerId: string,
  runtimeAbiVersion?: string,
  local = false,
): StrategyInput => {
  const effectiveRuntimeAbiVersion =
    runtimeAbiVersion ?? CURRENT_SEMANTIC_RUNTIME_ABI_VERSION
  const observationSchemaRuntimeAbiVersion =
    effectiveRuntimeAbiVersion === "strategy-runtime-abi-v1.14"
      ? "strategy-runtime-abi-v1.17"
      : effectiveRuntimeAbiVersion
  const schema =
    runtimeAbiVersion === undefined
      ? StrategyInputSchema
      : resolveStrategyInputSchema(observationSchemaRuntimeAbiVersion)
  if (schema === undefined) {
    throw new Error("Unsupported explicit StrategyInput runtime ABI selection.")
  }
  const base = createStrategyInputValue(state, playerId)
  if (effectiveRuntimeAbiVersion !== "strategy-runtime-abi-v1.19") {
    return schema.parse(base) as StrategyInput
  }
  const initialInitiativePlayerId = state.initialInitiativePlayerId
  if (initialInitiativePlayerId === undefined) {
    throw new Error("Successor GameState has no initial initiative owner.")
  }
  const input = schema.parse({
    ...base,
    initialInitiativePlayerId,
    hasInitialInitiative: initialInitiativePlayerId === playerId,
    roundInitiativePlayerId: state.initiativePlayerId,
    hasRoundInitiative: state.initiativePlayerId === playerId,
  }) as StrategyInput
  return local && usesAuthorInputs(state, playerId)
    ? Object.assign(input, selectionFacts(input))
    : input
}

export const createStrategyInputV119 = (
  state: GameState,
  playerId: string,
): StrategyInputV119 =>
  createStrategyInput(
    state,
    playerId,
    "strategy-runtime-abi-v1.19",
  ) as StrategyInputV119

const createStrategyInputValue = (state: GameState, playerId: string) => {
  const player = getPlayer(state, playerId)
  if (!player) {
    throw new Error(`Player not found: ${playerId}`)
  }
  const opponent = getOpponentPlayer(state, playerId)
  return {
    phaseNumber: state.phaseNumber,
    roundNumber: state.roundNumber,
    activationCount: state.activationCount,
    board: getFullBoardSnapshot(state),
    mySoldiers: state.soldiers
      .filter((soldier) => soldier.ownerPlayerId === playerId)
      .map(getSoldierSnapshot),
    enemySoldiers: state.soldiers
      .filter((soldier) => soldier.ownerPlayerId === opponent.id)
      .map(getSoldierSnapshot),
    startingSide: player.side,
    strategyMemory: player.strategyMemory,
  }
}

export const createSoldierBrainInput = (
  state: GameState,
  soldierId: string,
  cycleIndex: number,
  objective?: JsonValue,
  hasAdvancedThisActivation = false,
  runtimeAbiVersion?: string,
  visibility: LocalVisibility = "clear-v1",
  local = false,
  author?: ActivationSlotState["author"],
): SoldierBrainInput => {
  const soldier = getSoldier(state, soldierId)
  if (!soldier) {
    throw new Error(`Soldier not found: ${soldierId}`)
  }
  const value = {
    self: getSoldierSnapshot(soldier),
    awarenessGrid: createAwarenessGrid(state, soldier, visibility),
    cycleIndex,
    maxCycles: MAX_ACTIVATION_CYCLES,
    ...(objective === undefined ? {} : { objective }),
    soldierMemory: soldier.soldierMemory,
  }
  const effectiveRuntimeAbiVersion =
    runtimeAbiVersion ?? CURRENT_SEMANTIC_RUNTIME_ABI_VERSION
  const observationSchemaRuntimeAbiVersion =
    effectiveRuntimeAbiVersion === "strategy-runtime-abi-v1.14"
      ? "strategy-runtime-abi-v1.17"
      : effectiveRuntimeAbiVersion
  const schema =
    visibility !== "clear-v1" &&
    effectiveRuntimeAbiVersion === "strategy-runtime-abi-v1.19"
      ? CoveredSoldierBrainInputV1Schema
      : runtimeAbiVersion === undefined
        ? SoldierBrainInputSchema
        : resolveSoldierBrainInputSchema(observationSchemaRuntimeAbiVersion)
  if (schema === undefined) {
    throw new Error(
      "Unsupported explicit SoldierBrainInput runtime ABI selection.",
    )
  }
  const input = (
    effectiveRuntimeAbiVersion === "strategy-runtime-abi-v1.19"
      ? schema.parse({
          ...value,
          startingSide: getPlayer(state, soldier.ownerPlayerId)?.side,
          hasAdvancedThisActivation,
        })
      : schema.parse(value)
  ) as SoldierBrainInput
  return local && usesAuthorInputs(state, soldier.ownerPlayerId)
    ? Object.assign(
        input,
        soldierClock(state, cycleIndex),
        globalThis.structuredClone(
          author ?? { lastAction: null, activationMemory: null },
        ),
      )
    : input
}

export const createSoldierBrainInputV119 = (
  state: GameState,
  soldierId: string,
  cycleIndex: number,
  hasAdvancedThisActivation: boolean,
  objective?: JsonValue,
): SoldierBrainInputV119 =>
  createSoldierBrainInput(
    state,
    soldierId,
    cycleIndex,
    objective,
    hasAdvancedThisActivation,
    "strategy-runtime-abi-v1.19",
  ) as SoldierBrainInputV119
