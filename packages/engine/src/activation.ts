import {
  ROUND_ACTIVATION_COUNTS,
  REQUIRED_ACTIVATION_RULE,
  type ActivationOrder,
  type PlayerId,
} from "@cowards/spec"
import { getActiveSoldiers } from "./selectors.js"
import {
  event,
  type ActivationCount,
  type ActivationSlotState,
  type GameState,
  type RoundNumber,
} from "./types.js"

export const getActivationCountForRound = (
  roundNumber: RoundNumber,
): ActivationCount => ROUND_ACTIVATION_COUNTS[roundNumber]

export const getRoundPlayerOrder = (
  firstPlayerId: PlayerId,
  secondPlayerId: PlayerId,
  activationCount: ActivationCount,
): PlayerId[] => {
  const order: PlayerId[] = []
  for (let index = 0; index < activationCount; index += 1) {
    if (index % 2 === 0) {
      order.push(firstPlayerId, secondPlayerId)
    } else {
      order.push(secondPlayerId, firstPlayerId)
    }
  }
  return order
}

export const createActivationSlots = (
  state: GameState,
  selections: ReadonlyMap<PlayerId, ActivationOrder[]>,
  firstPlayerId: PlayerId,
  secondPlayerId: PlayerId,
  rule:
    | typeof REQUIRED_ACTIVATION_RULE
    | "historical" = REQUIRED_ACTIVATION_RULE,
): ActivationSlotState[] => {
  // The kernel has already validated the retained prefixes. Complete them
  // before interleaving, even if a player violation discarded all orders.
  const queues = new Map<PlayerId, ActivationOrder[]>()
  for (const playerId of [firstPlayerId, secondPlayerId]) {
    const orders = [...(selections.get(playerId) ?? [])]
    if (
      rule === REQUIRED_ACTIVATION_RULE &&
      orders.length < state.activationCount
    ) {
      // Roster order is Soldier number order and survives movement and losses.
      for (const soldier of getActiveSoldiers(state, playerId)) {
        if (orders.some((order) => order.soldierId === soldier.id)) continue
        orders.push({ soldierId: soldier.id })
        if (orders.length === state.activationCount) break
      }
    }
    queues.set(playerId, orders)
  }
  const order = getRoundPlayerOrder(
    firstPlayerId,
    secondPlayerId,
    state.activationCount,
  )
  const slots: ActivationSlotState[] = []

  for (const playerId of order) {
    const activationOrder = queues.get(playerId)?.shift()
    if (!activationOrder) {
      continue
    }
    const activationIndex = slots.length
    slots.push({
      activationId: `${state.phaseNumber}:${state.roundNumber}:${activationIndex}`,
      activationIndex,
      actingPlayerId: playerId,
      soldierId: activationOrder.soldierId,
      objective: activationOrder.objective,
      cycleIndex: 0,
      advanced: false,
      ended: false,
    })
  }

  return slots
}

const activationEventContext = (slot: ActivationSlotState) => ({
  activationId: slot.activationId,
  activationIndex: slot.activationIndex,
  actingPlayerId: slot.actingPlayerId,
  soldierId: slot.soldierId,
})

export const activationStartedEvent = (slot: ActivationSlotState) =>
  event(
    "ACTIVATION_STARTED",
    { soldierId: slot.soldierId },
    { context: activationEventContext(slot) },
  )
