import {
  revisionCallbacks,
  type CallbackVersion,
  revisionOrders,
  revisionCoordinates,
  type CoordinateMode,
  revisionVisibility,
  visibilityLabels,
  type LocalOrderContract,
  type LocalVisibility,
} from "@cowards/spec/local-settings"
import type { WorkshopTemplateSummary } from "./types.js"

export const memoryGuide =
  "In player coordinates your Soldiers always start at the bottom facing UP. Both callbacks receive read-only input.startingSide set to bottom. UP decreases y. RIGHT increases x. Use mySoldiers and enemySoldiers for allegiance and keep IDs unchanged. In global coordinates startingSide follows the physical position. Your side stays fixed regardless of position, facing or initiative and uses no memory or order space. Each Match starts with null StrategyMemory per player (32 KiB) and null SoldierMemory per Soldier (2 KiB). Each valid return replaces that private JSON value. Both persist across Rounds and Phases, and each Soldier remembers across Cycles and Activations. Return null to clear or when unused. Null means empty memory and can recur in any Round or Activation. To detect the opening Round, use phaseNumber === 1 && roundNumber === 1."

export type DraftSettings = {
  callbacks: CallbackVersion
  coordinateMode: CoordinateMode
  orderContract: LocalOrderContract
  visibility: LocalVisibility
}

// Only fresh local drafts opt in. Never use these defaults to decode history.
export const newStrategy = {
  callbacks: "author-v1",
  coordinateMode: "relative-v1",
  orderContract: "structured-v1",
  visibility: "stone-cover-v1",
} as const
export const classic = {
  callbacks: "classic",
  coordinateMode: "global-v1",
  orderContract: "json-v1",
  visibility: "clear-v1",
} as const

export function settingsForRevision(id: string): DraftSettings {
  return {
    callbacks: revisionCallbacks(id),
    coordinateMode: revisionCoordinates(id),
    orderContract: revisionOrders(id),
    visibility: revisionVisibility(id),
  }
}

export function settingsLabel(
  { orderContract, visibility, coordinateMode, callbacks }: DraftSettings,
  spectator = false,
) {
  return (
    (orderContract === "structured-v1" ? "Structured orders" : "JSON") +
    " · " +
    visibilityLabels[visibility] +
    (spectator
      ? " · Spectator coordinates"
      : coordinateMode === "relative-v1"
        ? " · Player coordinates"
        : " · Global coordinates") +
    (!spectator && callbacks === "author-v1" ? " · Author v1" : "")
  )
}

export function revisionLabel(id: string, spectator = false) {
  return settingsLabel(settingsForRevision(id), spectator)
}

export function localExample(
  template: Pick<
    WorkshopTemplateSummary,
    "source" | "structuredSource" | "label" | "sourceFormat"
  >,
  settings: DraftSettings,
) {
  const structured = settings.orderContract === "structured-v1"
  const source = structured ? template.structuredSource : template.source
  if (!source)
    throw Error("Missing Workshop example for " + template.sourceFormat)
  return {
    ...settings,
    source,
    label: structured ? "Scout" : template.label,
    sourceFormat: template.sourceFormat,
  }
}

export const authorGuide =
  "With author-v1, the Commander gets activeSoldiers, activeEnemies, requiredActivations and activationSchedule (team you or enemy, slot from 1). Soldiers get phaseNumber, roundNumber, inclusive boardBounds, cyclesRemaining including this Cycle and contractsAfterRound. lastAction starts null and gives your previous action and immediate result (BLOCKED, ADVANCED, PUSHED, TURNED or WAITED). ADVANCED and PUSHED report physical success, including returns. Read hasAdvancedThisActivation for credit. A successful MOVE earns Advance credit unless it returns to the square that Soldier left on its previous successful MOVE. A return is legal, even with a Push. It updates position, facing and the departure square, spends one Cycle and leaves the slot open. TURN, WAIT, blocks, skipped selections and Round or Phase changes preserve that square. Being Pushed by either team clears it and resets lastSuccessfulMoveDirection to null without granting credit. With no remembered square the next successful MOVE earns credit. Credit starts false and stays earned for the rest of the Activation, even after a return or displacement. After Cycle 12, remove all selected Soldiers still ACTIVE without credit together as FALLEN. Their squares are empty. This includes automatic fills and early closures. Invalid decisions close the slot immediately. Check victory once after removal, before contraction. Mutual elimination draws. Combat ending the Match cancels cleanup. WAIT takes one Cycle facing the same way without advancing. activationMemory starts null per slot. Omit to retain, replace with JSON or clear with null. Share 2 KiB with SoldierMemory."
