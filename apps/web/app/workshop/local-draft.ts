import {
  revisionOrders,
  revisionVisibility,
  visibilityLabels,
  type LocalOrderContract,
  type LocalVisibility,
} from "@cowards/spec/local-settings"
import type { WorkshopTemplateSummary } from "./types.js"

export const memoryGuide =
  "Each Match starts with null StrategyMemory per player (32 KiB) and null SoldierMemory per Soldier (2 KiB). Each valid return replaces that private JSON value. Both persist across Rounds and Phases, and each Soldier remembers across Cycles and Activations. Return null to clear or when unused. To detect the opening Round, use phaseNumber === 1 && roundNumber === 1."

export type DraftSettings = {
  orderContract: LocalOrderContract
  visibility: LocalVisibility
}

// Only fresh local drafts opt in. Never use these defaults to decode history.
export const newStrategy = {
  orderContract: "structured-v1",
  visibility: "stone-cover-v1",
} as const
export const classic = {
  orderContract: "json-v1",
  visibility: "clear-v1",
} as const

export function settingsForRevision(id: string): DraftSettings {
  return {
    orderContract: revisionOrders(id),
    visibility: revisionVisibility(id),
  }
}

export function settingsLabel({ orderContract, visibility }: DraftSettings) {
  return (
    (orderContract === "structured-v1" ? "Structured orders" : "JSON") +
    " · " +
    visibilityLabels[visibility]
  )
}

export function revisionLabel(id: string) {
  return settingsLabel(settingsForRevision(id))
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
