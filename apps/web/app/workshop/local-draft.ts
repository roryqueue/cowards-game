import {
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
  coordinateMode: CoordinateMode
  orderContract: LocalOrderContract
  visibility: LocalVisibility
}

// Only fresh local drafts opt in. Never use these defaults to decode history.
export const newStrategy = {
  coordinateMode: "relative-v1",
  orderContract: "structured-v1",
  visibility: "stone-cover-v1",
} as const
export const classic = {
  coordinateMode: "global-v1",
  orderContract: "json-v1",
  visibility: "clear-v1",
} as const

export function settingsForRevision(id: string): DraftSettings {
  return {
    coordinateMode: revisionCoordinates(id),
    orderContract: revisionOrders(id),
    visibility: revisionVisibility(id),
  }
}

export function settingsLabel(
  { orderContract, visibility, coordinateMode }: DraftSettings,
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
        : " · Global coordinates")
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
