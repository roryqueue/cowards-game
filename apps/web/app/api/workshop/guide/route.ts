import { practiceOpponents } from "@cowards/spec"
import {
  isLocalVisibility,
  isCallbackVersion,
  isCoordinateMode,
  coordinateModes,
  localOrderContracts,
  visibilityLabels,
} from "@cowards/spec/local-settings"
import {
  workshopOwner,
  workshopSignInRequired,
} from "../../../../lib/local-workshop.js"
import { localWorkshopEnabled } from "../../../../lib/workshop-read-service-adapter.js"
import {
  localExample,
  authorGuide,
  memoryGuide,
  newStrategy,
} from "../../../workshop/local-draft.js"
import { listPracticeTemplates } from "../../../workshop/server.js"

export async function GET(request: Request) {
  if (!localWorkshopEnabled()) return new Response(null, { status: 404 })
  const owner = await workshopOwner()
  if (!owner?.handle) return workshopSignInRequired()
  const params = new URL(request.url).searchParams
  const language = params.get("sourceFormat")
  const headers = { "cache-control": "private, no-store" }
  if (!language)
    return Response.json(
      {
        handle: owner.handle,
        ranked: false,
        defaults: newStrategy,
        coordinateModes,
        languages: ["typescript", "python", "rust", "zig"],
        orderContracts: localOrderContracts,
        visibility: visibilityLabels,
        arenas: ["smoke", "standard-cross"],
        soloOpponents: ["cautious", "reckless"],
        seriesOpponents: practiceOpponents,
        series:
          "JSON and Clear only. Four Matches per opponent or 20 for all five.",
        rules:
          "Commander sees the full board. Activate 1, 2, 3, then 4 distinct friendly ACTIVE Soldiers each Phase, or all remaining if fewer. The engine keeps valid orders in sequence and fills missing slots by ascending Soldier number without objectives. Structured objectives are optional {targetX, targetY, signal} integers inside current bounds with signal 0–15. Each Cycle a Soldier sees a fresh 5×5 grid. UNKNOWN may be occupied. Keep source within 64 KiB. " +
          memoryGuide +
          " " +
          authorGuide,
      },
      { headers },
    )
  const template = listPracticeTemplates().find(
    (t) => t.sourceFormat === language,
  )
  const orderContract = params.get("orderContract") ?? newStrategy.orderContract
  const callbacks = params.get("callbacks") ?? newStrategy.callbacks
  const coordinateMode =
    params.get("coordinateMode") ?? newStrategy.coordinateMode
  const visibility = params.get("visibility") ?? newStrategy.visibility
  if (
    !template ||
    !isCallbackVersion(callbacks) ||
    !isCoordinateMode(coordinateMode) ||
    (orderContract !== "structured-v1" && orderContract !== "json-v1") ||
    !isLocalVisibility(visibility)
  )
    return Response.json(
      { error: "Unknown language or settings." },
      { status: 400, headers },
    )
  return Response.json(
    localExample(template, {
      orderContract,
      visibility,
      callbacks,
      coordinateMode,
    }),
    {
      headers,
    },
  )
}
